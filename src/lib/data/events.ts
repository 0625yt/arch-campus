import { logServerError } from "@/lib/server-log";
import "server-only";
import { isImportedClassInsideCourseTerm } from "@/lib/course-term";
import { kstDateKey, kstStartOfDay } from "@/lib/kst";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/types";

type EventRow = Database["public"]["Tables"]["events"]["Row"];

export interface EventView {
  id: string;
  assignmentProjectId?: string | null;
  academicSource?: { school: string; url: string | null };
  courseId: string | null;
  courseName: string | null;
  courseColor: string | null;
  /** 학기 시작일 (ISO date) — 시간표 등록 시 박힘. N주차 계산용 */
  courseTermStart: string | null;
  /** 과목별 학기 종료일. 자동 시간표가 학기 밖으로 새는 것을 막는 경계. */
  courseTermEnd: string | null;
  kind: EventRow["kind"];
  title: string;
  notes: string | null;
  startsAt: string;
  endsAt: string | null;
  allDay: boolean;
  weightPercent: number | null;
  confidence: number | null;
  confirmed: boolean;
  /** 강의계획서·공지 등 이 일정이 나온 자료. 직접 입력 일정이면 null. */
  sourceMaterialId: string | null;
  sourceMaterialTitle: string | null;
  sourceMaterialType: Database["public"]["Tables"]["materials"]["Row"]["type"] | null;
  /** 일정별 색상 (#RRGGBB). NULL이면 courseColor → kindFallback 순. */
  color: string | null;
  /** 강의실·온라인 링크·장소. */
  location: string | null;
  /** iCalendar RRULE 문자열. NULL이면 단발성. */
  recurrenceRule: string | null;
  repeatGroupId?: string | null;
  repeatIndex?: number | null;
  repeatFrequency?: EventRow["repeat_frequency"];
  repeatUntil?: string | null;
  /** 시작 N분 전 알림. NULL이면 알림 없음. 0/10/60/1440 같은 값. */
  reminderMinutes: number | null;
}

interface EventJoinRaw {
  id: string;
  assignment_project_id: string | null;
  course_id: string | null;
  kind: EventRow["kind"];
  title: string;
  notes: string | null;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  weight_percent: number | null;
  confidence: number | null;
  confirmed: boolean;
  source_material_id: string | null;
  color: string | null;
  location: string | null;
  recurrence_rule: string | null;
  repeat_group_id: string | null;
  repeat_index: number | null;
  repeat_frequency: EventRow["repeat_frequency"];
  repeat_until: string | null;
  reminder_minutes: number | null;
  courses: {
    id: string;
    name: string;
    color: string | null;
    term_start: string | null;
    term_end: string | null;
  } | null;
}

function mapEvent(
  row: EventJoinRaw,
  sourceById?: Map<
    string,
    { title: string; type: Database["public"]["Tables"]["materials"]["Row"]["type"] }
  >,
): EventView {
  const source = row.source_material_id ? sourceById?.get(row.source_material_id) : null;
  return {
    id: row.id,
    assignmentProjectId: row.assignment_project_id,
    courseId: row.course_id,
    courseName: row.courses?.name ?? null,
    courseColor: row.courses?.color ?? null,
    courseTermStart: row.courses?.term_start ?? null,
    courseTermEnd: row.courses?.term_end ?? null,
    kind: row.kind,
    title: row.title,
    notes: row.notes,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    allDay: row.all_day,
    weightPercent: row.weight_percent,
    confidence: row.confidence,
    confirmed: row.confirmed,
    sourceMaterialId: row.source_material_id,
    sourceMaterialTitle: source?.title ?? null,
    sourceMaterialType: source?.type ?? null,
    color: row.color,
    location: row.location,
    recurrenceRule: row.recurrence_rule,
    repeatGroupId: row.repeat_group_id,
    repeatIndex: row.repeat_index,
    repeatFrequency: row.repeat_frequency,
    repeatUntil: row.repeat_until,
    reminderMinutes: row.reminder_minutes,
  };
}

const SELECT_COLS =
  "id, course_id, assignment_project_id, kind, title, notes, starts_at, ends_at, all_day, weight_percent, confidence, confirmed, source_material_id, color, location, recurrence_rule, repeat_group_id, repeat_index, repeat_frequency, repeat_until, reminder_minutes, courses(id, name, color, term_start, term_end)";

/** Which of these entries are on the calendar. */
export async function eventIdsAmong(ownerId: string, ids: string[]): Promise<string[]> {
  if (!ids.length) return [];
  const { data } = await getAdminSupabase()
    .from("events")
    .select("id")
    .eq("owner_id", ownerId)
    .in("id", ids);
  return (data ?? []).map((row) => row.id);
}

export async function listEventsBetween(opts: {
  ownerId: string;
  fromIso: string;
  toIso: string;
}): Promise<EventView[]> {
  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("events")
    .select(SELECT_COLS)
    .eq("owner_id", opts.ownerId)
    .lt("starts_at", opts.toIso)
    // 범위 전에 시작해 범위 안까지 이어지는 종일·다일 일정도 포함한다.
    .or(`starts_at.gte.${opts.fromIso},ends_at.gte.${opts.fromIso}`)
    .order("starts_at", { ascending: true });

  if (error) {
    logServerError("[events] range query failed", error.message);
    throw new Error("일정을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.", { cause: error });
  }
  if (!data) return [];
  const rows = data as unknown as EventJoinRaw[];
  const sourceById = await loadSourceMaterialMap(opts.ownerId, rows);
  return rows.map((row) => mapEvent(row, sourceById)).filter(isImportedClassInsideCourseTerm);
}

export async function searchSavedCalendarEvents(ownerId: string, search: string) {
  const admin = getAdminSupabase();
  const { data: matches, error } = await admin.rpc("find_saved_calendar_events", {
    p_owner: ownerId,
    p_query: search,
  });
  if (error) throw error;
  const ids = (matches ?? []).slice(0, 50).map(({ id }) => id);
  if (ids.length === 0) return { events: [], more: false };

  const { data, error: eventError } = await admin
    .from("events")
    .select(SELECT_COLS)
    .eq("owner_id", ownerId)
    .in("id", ids);
  if (eventError) throw eventError;
  const rows = new Map(((data ?? []) as unknown as EventJoinRaw[]).map((row) => [row.id, row]));
  const ordered = ids.flatMap((id) => {
    const event = rows.get(id);
    return event ? [event] : [];
  });
  const sourceById = await loadSourceMaterialMap(ownerId, ordered);
  return {
    events: ordered.map((row) => mapEvent(row, sourceById)).filter(isImportedClassInsideCourseTerm),
    more: (matches?.length ?? 0) > ids.length,
  };
}

export async function listUpcomingEvents(opts: {
  ownerId: string;
  limit?: number;
  /** Drop class sessions in the query so they cannot use up the limit before deadlines. */
  excludeClasses?: boolean;
}): Promise<EventView[]> {
  const admin = getAdminSupabase();
  const now = new Date();
  const nowIso = now.toISOString();
  const todayIso = kstStartOfDay(now).toISOString();
  const requestedLimit = opts.limit ?? 8;
  let query = admin.from("events").select(SELECT_COLS).eq("owner_id", opts.ownerId);
  if (opts.excludeClasses) query = query.neq("kind", "class");
  const { data, error } = await query
    // 오늘 종일 일정과 이미 시작했지만 아직 끝나지 않은 일정도 후보에 포함한다.
    .or(`starts_at.gte.${todayIso},ends_at.gt.${nowIso}`)
    .order("starts_at", { ascending: true })
    // 레거시 학기 밖 수업을 거른 뒤에도 요청 개수를 채울 수 있게 여유 있게 읽는다.
    .limit(Math.min(100, Math.max(32, requestedLimit * 4)));

  if (error) throw new Error("다가오는 일정을 불러오지 못했어요.", { cause: error });
  const rows = data as unknown as EventJoinRaw[];
  const sourceById = await loadSourceMaterialMap(opts.ownerId, rows);
  return rows
    .map((row) => mapEvent(row, sourceById))
    .filter(isImportedClassInsideCourseTerm)
    .filter((event) => isUpcomingEvent(event, now))
    .slice(0, requestedLimit);
}

/** 종일 일정은 KST 해당 날짜가 끝날 때까지, 시간 일정은 실제 종료까지 유지한다. */
export function isUpcomingEvent(
  event: Pick<EventView, "startsAt" | "endsAt" | "allDay">,
  now: Date,
): boolean {
  const startsAt = Date.parse(event.startsAt);
  if (!Number.isFinite(startsAt)) return false;
  if (startsAt >= now.getTime()) return true;
  if (event.endsAt && Date.parse(event.endsAt) > now.getTime()) return true;
  return event.allDay && kstDateKey(event.startsAt) === kstDateKey(now);
}

async function loadSourceMaterialMap(
  ownerId: string,
  rows: EventJoinRaw[],
): Promise<
  Map<string, { title: string; type: Database["public"]["Tables"]["materials"]["Row"]["type"] }>
> {
  const ids = Array.from(
    new Set(rows.map((row) => row.source_material_id).filter((id): id is string => Boolean(id))),
  );
  if (ids.length === 0) return new Map();

  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("materials")
    .select("id, title, type")
    .eq("owner_id", ownerId)
    .in("id", ids);

  if (error || !data) return new Map();
  return new Map(data.map((row) => [row.id, { title: row.title, type: row.type }]));
}

export async function deleteEvent(opts: { ownerId: string; eventId: string }): Promise<boolean> {
  const admin = getAdminSupabase();
  const { error } = await admin
    .from("events")
    .delete()
    .eq("id", opts.eventId)
    .eq("owner_id", opts.ownerId);
  return !error;
}
