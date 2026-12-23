import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { ZodError, z } from "zod";
import { tryGetOwnerId } from "@/lib/auth";
import { validateEventRange, validateEventTimestamp } from "@/lib/calendar-event-time";
import { buildRepeatOccurrences, calendarRepeatFrequencies } from "@/lib/calendar-repetition";
import { listEventsBetween } from "@/lib/data/events";
import { loadUniversityCalendar } from "@/lib/data/universities";
import { ReminderMinutes } from "@/lib/push-schema";
import { studentMessage } from "@/lib/student-error";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/types";

export const runtime = "nodejs";

type EventInsert = Database["public"]["Tables"]["events"]["Insert"];

interface OkResponse {
  ok: true;
  event: { id: string; title: string; startsAt: string };
  count: number;
}

interface ErrResponse {
  ok: false;
  error: string;
}

const RangeQuery = z.object({
  from: z.string().datetime(),
  to: z.string().datetime(),
});

/** 일·주·월·년 보기 이동 시 필요한 범위만 다시 불러온다. */
export async function GET(req: Request): Promise<NextResponse> {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) {
    return NextResponse.json({ ok: false, error: "로그인이 필요해요" }, { status: 401 });
  }

  const url = new URL(req.url);
  const parsed = RangeQuery.safeParse({
    from: url.searchParams.get("from"),
    to: url.searchParams.get("to"),
  });
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "조회 날짜 범위가 잘못됐어요." }, { status: 400 });
  }

  const fromMs = Date.parse(parsed.data.from);
  const toMs = Date.parse(parsed.data.to);
  const maxRangeMs = 370 * 24 * 60 * 60 * 1000;
  if (toMs <= fromMs || toMs - fromMs > maxRangeMs) {
    return NextResponse.json(
      { ok: false, error: "조회 범위는 1일 이상 370일 이하여야 해요." },
      { status: 400 },
    );
  }

  try {
    const [events, academic] = await Promise.all([
      listEventsBetween({ ownerId, fromIso: parsed.data.from, toIso: parsed.data.to }),
      loadUniversityCalendar(ownerId, parsed.data.from, parsed.data.to).catch(() => null),
    ]);
    return NextResponse.json({ ok: true, events: [...events, ...(academic?.events ?? [])] });
  } catch (error) {
    console.error("[events] 범위 조회 실패", error);
    return NextResponse.json(
      { ok: false, error: "일정을 불러오지 못했어요. 잠시 후 다시 시도해주세요." },
      { status: 500 },
    );
  }
}

/**
 * 단발성 일정 직접 추가용. class kind는 받지 않음 — 그건 시간표 업로드 경로의 책임.
 *
 * 사용 흐름:
 *   - 강의계획서 없는 과목의 시험·과제 직접 입력
 *   - "내일 동아리 모임" 같은 etc 일정
 *   - course_id는 옵셔널 — 있으면 캘린더에 컬러 매칭, 없으면 미분류
 */
const CreateBody = z
  .object({
    request_id: z.string().uuid().optional(),
    assignment_project_id: z.uuid().optional(),
    course_id: z.string().uuid().nullable().optional(),
    kind: z.enum(["exam", "assignment", "presentation", "etc"]),
    title: z.string().min(1).max(120),
    notes: z.string().max(2000).nullable().optional(),
    starts_at: z.string().datetime(),
    ends_at: z.string().datetime().nullable().optional(),
    all_day: z.boolean().optional().default(false),
    weight_percent: z.number().min(0).max(100).nullable().optional(),
    color: z
      .string()
      .regex(/^#[0-9A-Fa-f]{6}$/, "색은 #RRGGBB 형식이어야 해요")
      .nullable()
      .optional(),
    location: z.string().max(200).nullable().optional(),
    reminder_minutes: ReminderMinutes.optional(),
    repeat: z
      .object({ frequency: z.enum(calendarRepeatFrequencies), until: z.iso.date() })
      .strict()
      .optional(),
  })
  .strict();

export async function POST(req: Request): Promise<NextResponse<OkResponse | ErrResponse>> {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) {
    return NextResponse.json({ ok: false, error: "로그인이 필요해요" }, { status: 401 });
  }

  let body: z.infer<typeof CreateBody>;
  try {
    body = CreateBody.parse(await req.json());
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

  if (
    body.assignment_project_id &&
    (body.kind !== "assignment" || body.repeat || body.assignment_project_id !== body.request_id)
  )
    return NextResponse.json(
      { ok: false, error: "과제 마감 정보를 확인해 주세요." },
      { status: 400 },
    );

  const title = body.title.trim();
  if (!title) {
    return NextResponse.json({ ok: false, error: "제목을 적어주세요" }, { status: 400 });
  }
  const rangeError = validateEventRange(body.starts_at, body.ends_at ?? null);
  if (rangeError) {
    return NextResponse.json({ ok: false, error: rangeError }, { status: 400 });
  }

  const admin = getAdminSupabase();

  // course_id 있으면 본인 소유 강의인지 확인
  if (body.course_id) {
    const { data: course, error } = await admin
      .from("courses")
      .select("id")
      .eq("id", body.course_id)
      .eq("owner_id", ownerId)
      .maybeSingle();
    if (error) {
      return NextResponse.json(
        { ok: false, error: "강의 정보를 확인하지 못했어요. 잠시 후 다시 시도해주세요." },
        { status: 500 },
      );
    }
    if (!course) {
      return NextResponse.json({ ok: false, error: "강의를 찾을 수 없어요" }, { status: 404 });
    }
  }

  const repeat = body.repeat;
  const firstId = body.request_id ?? randomUUID();
  let occurrences = [{ startsAt: body.starts_at, endsAt: body.ends_at ?? null }];
  if (repeat) {
    if (validateEventTimestamp(repeat.until)) {
      return NextResponse.json(
        { ok: false, error: "반복 종료일을 확인해 주세요." },
        { status: 400 },
      );
    }
    const result = buildRepeatOccurrences({
      startsAt: body.starts_at,
      endsAt: body.ends_at ?? null,
      until: repeat.until,
      frequency: repeat.frequency,
    });
    if (result.error !== undefined) {
      return NextResponse.json({ ok: false, error: result.error }, { status: 400 });
    }
    occurrences = result.dates;
  }

  const insert: EventInsert = {
    id: firstId,
    ...(body.assignment_project_id ? { assignment_project_id: body.assignment_project_id } : {}),
    owner_id: ownerId,
    course_id: body.course_id ?? null,
    kind: body.kind,
    title,
    notes: body.notes?.trim() ? body.notes.trim() : null,
    starts_at: body.starts_at,
    ends_at: body.ends_at ?? null,
    all_day: body.all_day ?? false,
    weight_percent: body.weight_percent ?? null,
    confirmed: true, // 사용자가 직접 입력 = 무조건 확정
    color: body.color ?? null,
    location: body.location?.trim() ? body.location.trim() : null,
    reminder_minutes: body.reminder_minutes ?? null,
  };

  const rows = occurrences.map(({ startsAt, endsAt }, index) => ({
    ...insert,
    id: index === 0 ? firstId : randomUUID(),
    starts_at: startsAt,
    ends_at: endsAt,
    repeat_group_id: repeat ? firstId : null,
    repeat_index: repeat ? index : null,
    repeat_frequency: repeat?.frequency ?? null,
    repeat_until: repeat?.until ?? null,
  }));
  const saved = await admin.from("events").insert(rows).select("id, title, starts_at");
  let first = saved.data?.find((event) => event.id === firstId);
  let count = saved.data?.length ?? 0;
  if (saved.error?.code === "23505" && body.request_id) {
    const previous = await admin
      .from("events")
      .select("id, title, starts_at, repeat_group_id")
      .eq("id", firstId)
      .eq("owner_id", ownerId)
      .maybeSingle();
    first = previous.data ?? undefined;
    if (previous.data?.repeat_group_id) {
      const previousCount = await admin
        .from("events")
        .select("id", { count: "exact", head: true })
        .eq("owner_id", ownerId)
        .eq("repeat_group_id", previous.data.repeat_group_id);
      count = previousCount.count ?? 1;
    } else if (first) count = 1;
  }
  if (!first) {
    return NextResponse.json(
      { ok: false, error: "일정을 추가하지 못했어요. 잠시 후 다시 시도해 주세요." },
      { status: 500 },
    );
  }

  // 캘린더 이벤트 추가 후 즉시 반영돼야 하는 모든 페이지를 무효화.
  // today는 "다가오는 일정"을 RSC로 그리므로 빠뜨리면 새 이벤트가 안 보임 (CRUD-2 결함).
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/calendar");
  return NextResponse.json({
    ok: true,
    event: { id: first.id, title: first.title, startsAt: first.starts_at },
    count,
  });
}
