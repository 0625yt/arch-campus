import { NextResponse } from "next/server";
import { z } from "zod";
import { tryGetOwnerId } from "@/lib/auth";
import { estimateCost, generate, getModelVendor } from "@/lib/claude";
import { supportedEventWeight } from "@/lib/event-weight";
import { kstDateKey } from "@/lib/kst";
import { loadPrompt } from "@/lib/prompts";
import { guardRateLimit, type RateLimitErrBody } from "@/lib/ratelimit";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 30;

const ReqBody = z
  .object({
    text: z.string().trim().min(1).max(2000),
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
        confidence: z.number().min(0).max(1),
      }),
    )
    .max(20),
});

type DraftEvent = z.infer<typeof DraftSchema>["events"][number];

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

  const aiBlock = await guardRateLimit("ai", ownerId);
  if (aiBlock) return aiBlock;

  let body: z.infer<typeof ReqBody>;
  try {
    body = ReqBody.parse(await req.json());
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: `입력 검증 실패: ${e instanceof Error ? e.message : "unknown"}` },
      { status: 400 },
    );
  }

  // today를 모델에 명시. "내일·다음 주" 같은 상대 표현 절대화에 필요.
  const today = new Date();
  const weekdayKst = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    weekday: "long",
  }).format(today);

  let result: Awaited<ReturnType<typeof generate>>;
  try {
    result = await generate({
      tool: "event-parse",
      rulePrompt: loadPrompt("event-parse"),
      dynamicContext: `오늘은 ${kstDateKey(today)} ${weekdayKst} (KST, UTC+09:00).`,
      userInput: body.text,
      maxTokens: 4096,
      temperature: 0.2,
    });
  } catch (e) {
    return NextResponse.json(
      {
        ok: false,
        error: `일정 문장을 읽지 못했어요: ${e instanceof Error ? e.message : "unknown"}`,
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

  let parsed: z.infer<typeof DraftSchema> | null = null;
  try {
    const json = JSON.parse(cleaned);
    parsed = DraftSchema.parse(json);
    parsed.events = parsed.events.map((event) => ({
      ...event,
      weight_percent: supportedEventWeight(event.weight_percent, body.text),
    }));
  } catch {
    parsed = null;
  }

  // Even a rejected model response may be billed.
  await (async () => {
    const { error } = await getAdminSupabase()
      .from("generations")
      .insert({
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
      });
    if (error) console.error("[event-parse] usage record failed", error.code);
  })().catch(() => console.error("[event-parse] usage record unavailable"));

  if (!parsed) {
    return NextResponse.json(
      { ok: false, error: "일정 미리보기를 만들지 못했어요. 문장을 나눠 다시 시도해 주세요." },
      { status: 502 },
    );
  }
  return NextResponse.json({ ok: true, events: parsed.events, modelId: result.modelId });
}
