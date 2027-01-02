import { NextResponse } from "next/server";
import { ZodError, z } from "zod";
import { AI_RESERVE_USD } from "@/lib/ai-budget";
import { tryGetOwnerId } from "@/lib/auth";
import { estimateCost, generate, getModelVendor } from "@/lib/claude";
import { logGenerationUsage } from "@/lib/data/generation-log";
import {
  buildEventParseContext,
  mondayOfDateKey,
  normalizeReminder,
  normalizeRepeat,
  type ParsedRepeat,
  passedRepeatShiftDays,
  tidyEventTitle,
} from "@/lib/event-parse";
import { supportedEventWeight } from "@/lib/event-weight";
import { kstDateKey, kstDateKeyToIso, kstTimeLabel } from "@/lib/kst";
import { loadPrompt } from "@/lib/prompts";
import { guardRateLimit, type RateLimitErrBody } from "@/lib/ratelimit";
import { logServerError } from "@/lib/server-log";
import { studentMessage } from "@/lib/student-error";

export const runtime = "nodejs";
export const maxDuration = 30;

const ReqBody = z
  .object({
    // A pasted course notice (LMS announcement) is often a few thousand characters.
    text: z.string().trim().min(1).max(6000),
  })
  .strict();

const DraftSchema = z.object({
  events: z
    .array(
      z.object({
        title: z.string().min(1).max(80),
        kind: z.enum(["exam", "assignment", "presentation", "etc"]),
        starts_at: z.string().datetime({ offset: true }),
        ends_at: z.string().datetime({ offset: true }).nullable(),
        all_day: z.boolean(),
        weight_percent: z.number().min(0).max(100).nullable(),
        notes: z.string().max(2000).nullable(),
        // Optional so an older-style answer without them still parses.
        // No length cap here: a long meeting link moves to notes instead of failing every event.
        location: z.string().nullable().optional(),
        repeat: z
          .object({ frequency: z.string(), until: z.string().nullable().optional() })
          .nullable()
          .optional(),
        reminder_minutes: z.number().nullable().optional(),
        week_only: z.boolean().optional(),
        confidence: z.number().min(0).max(1),
      }),
    )
    .max(20),
});

type ModelEvent = z.infer<typeof DraftSchema>["events"][number];

interface DraftEvent
  extends Omit<ModelEvent, "location" | "repeat" | "reminder_minutes" | "week_only"> {
  location: string | null;
  repeat: ParsedRepeat | null;
  reminder_minutes: number | null;
  week_only: boolean;
  /** For a week-only draft that named a time ("다음 주 저녁 7시"): HH:MM to keep once a day is picked. */
  week_time: string | null;
  /** End HH:MM on the same day as week_time, when the sentence gave a range. */
  week_end_time: string | null;
}

const LOCATION_MAX = 200;
const NOTES_MAX = 2000;

function shiftIso(value: string, days: number): string {
  return days ? new Date(Date.parse(value) + days * 86_400_000).toISOString() : value;
}

/** A month/day ("3월 22일", "3/22", "3.22") followed within a few characters by 자정. */
const MIDNIGHT_MENTION =
  /(?<!\d)(\d{1,2})\s*(?:월\s*(\d{1,2})\s*일|[/.]\s*(\d{1,2})(?!\d))[^\n.,;0-9]{0,12}자정/g;

/**
 * "22일 자정까지" ends the 22nd. A model that puts a deadline at 00:00 of that day would
 * show it a whole day early, so a deadline at exactly midnight moves to 23:59 the same day.
 */
function midnightDeadline(event: ModelEvent, sourceText: string): ModelEvent {
  if (event.all_day || event.kind !== "assignment" || !sourceText.includes("자정")) return event;
  if (kstTimeLabel(event.starts_at) !== "00:00") return event;
  // Only when this very date is followed by 자정 ("3/22(월) 자정", "3월 22일 자정까지"),
  // so an exact "22일 오전 0시" next to another 자정 deadline stays as it is.
  const dateKey = kstDateKey(event.starts_at);
  const [, month, day] = dateKey.split("-").map(Number);
  const named = [...sourceText.matchAll(MIDNIGHT_MENTION)].some(
    (match) => Number(match[1]) === month && Number(match[2] ?? match[3]) === day,
  );
  if (!named) return event;
  return { ...event, starts_at: kstDateKeyToIso(dateKey, "23:59") };
}

function normalizeEvent(raw: ModelEvent, sourceText: string, now: Date): DraftEvent {
  const event = midnightDeadline(raw, sourceText);
  const weekOnly = event.week_only === true;
  const passedShift = weekOnly
    ? 0
    : passedRepeatShiftDays(event.starts_at, event.all_day, event.repeat?.frequency, now);
  // A week without a day is a placeholder on that week's Monday, all day, for the user to pick;
  // a named time is kept in week_time and applied once the day is picked.
  const startsAt = weekOnly
    ? kstDateKeyToIso(mondayOfDateKey(kstDateKey(event.starts_at)), "09:00")
    : shiftIso(event.starts_at, passedShift);
  const startKey = kstDateKey(startsAt);
  const weekTime = weekOnly && !event.all_day ? kstTimeLabel(event.starts_at) : null;
  const weekEndTime =
    weekTime &&
    event.ends_at &&
    kstDateKey(event.ends_at) === kstDateKey(event.starts_at) &&
    Date.parse(event.ends_at) > Date.parse(event.starts_at)
      ? kstTimeLabel(event.ends_at)
      : null;
  const location = event.location?.trim() || null;
  const locationFits = !location || location.length <= LOCATION_MAX;
  const notes = locationFits
    ? event.notes
    : [location, event.notes?.trim()].filter(Boolean).join("\n").slice(0, NOTES_MAX);
  return {
    ...event,
    title: tidyEventTitle(event.title).slice(0, 80),
    starts_at: startsAt,
    ends_at: weekOnly ? null : event.ends_at && shiftIso(event.ends_at, passedShift),
    all_day: weekOnly ? true : event.all_day,
    confidence: weekOnly ? Math.min(event.confidence, 0.5) : event.confidence,
    weight_percent: supportedEventWeight(event.weight_percent, sourceText),
    notes,
    location: locationFits ? location : null,
    repeat: weekOnly ? null : normalizeRepeat(event.repeat, startKey),
    reminder_minutes: normalizeReminder(event.reminder_minutes),
    week_only: weekOnly,
    week_time: weekTime,
    week_end_time: weekEndTime,
  };
}

interface OkResponse {
  ok: true;
  events: DraftEvent[];
  modelId: string;
}

interface ErrResponse {
  ok: false;
  error: string;
}

export async function POST(
  req: Request,
): Promise<NextResponse<OkResponse | ErrResponse | RateLimitErrBody>> {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) {
    return NextResponse.json({ ok: false, error: "로그인이 필요해요" }, { status: 401 });
  }

  const aiBlock = await guardRateLimit("ai", ownerId, { aiReserveUsd: AI_RESERVE_USD.small });
  if (aiBlock) return aiBlock;

  let body: z.infer<typeof ReqBody>;
  try {
    body = ReqBody.parse(await req.json());
  } catch (e) {
    return NextResponse.json(
      {
        ok: false,
        error: studentMessage(
          e instanceof ZodError ? e.issues[0]?.message : e,
          "입력한 내용을 다시 확인해 주세요.",
        ),
      },
      { status: 400 },
    );
  }

  const now = new Date();
  let result: Awaited<ReturnType<typeof generate>>;
  try {
    result = await generate({
      tool: "event-parse",
      rulePrompt: loadPrompt("event-parse"),
      dynamicContext: buildEventParseContext(now),
      userInput: body.text,
      maxTokens: 4096,
      temperature: 0.2,
    });
  } catch (e) {
    logServerError("[events.draft] generate failed", e);
    return NextResponse.json(
      {
        ok: false,
        error: studentMessage(e, "일정 문장을 읽지 못했어요. 잠시 후 다시 시도해 주세요."),
      },
      { status: 502 },
    );
  }

  // 모델이 ```json 펜스를 가끔 붙임. 떼고 파싱.
  const cleaned = result.text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim();

  let parsed: { events: DraftEvent[] } | null = null;
  try {
    const json = JSON.parse(cleaned);
    const events = DraftSchema.parse(json).events.map((event) =>
      normalizeEvent(event, body.text, now),
    );
    parsed = { events };
  } catch {
    parsed = null;
  }

  // Even a rejected model response may be billed.
  await logGenerationUsage({
    owner_id: ownerId,
    tool: "event-parse",
    model_id: result.modelId,
    model_provider: getModelVendor(result.modelId),
    input_tokens: result.usage.inputTokens,
    output_tokens: result.usage.outputTokens,
    cache_read_tokens: result.usage.cacheReadTokens,
    cache_creation_tokens: result.usage.cacheCreationTokens,
    cost_usd: estimateCost(result.usage, result.modelId),
    status: parsed ? "ok" : "rejected",
  }).catch(() => console.error("[event-parse] usage record unavailable"));

  if (!parsed) {
    return NextResponse.json(
      { ok: false, error: "일정 미리보기를 만들지 못했어요. 문장을 나눠 다시 시도해 주세요." },
      { status: 502 },
    );
  }
  return NextResponse.json({ ok: true, events: parsed.events, modelId: result.modelId });
}
