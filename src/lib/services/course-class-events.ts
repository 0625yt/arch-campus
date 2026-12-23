import "server-only";
import { expandWeekly } from "@/lib/class-weeks";
import { kstDateKey, kstDateKeyToIso } from "@/lib/kst";
import type { TimetableSlotT } from "@/lib/schemas";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Database, Json } from "@/lib/supabase/types";
import { parseScheduleString } from "@/lib/timetable-grid";
import { resolveTermBounds } from "@/lib/timetable-validation";

type CourseUpdate = Database["public"]["Tables"]["courses"]["Update"];

const TERM_LABEL: Record<string, string> = {
  spring: "1학기",
  summer: "여름학기",
  fall: "2학기",
  winter: "겨울학기",
};

const KST_WEEKDAY = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

export type CourseEditResult = { ok: true } | { ok: false; reason: "not_found" | "failed" };

/**
 * Saves a course edit and brings its class events in line, in one database transaction.
 *
 * The calendar reads class times from `events`, not from `courses.schedule`, so an edit
 * that changed only the course left the old class times on the calendar. With a schedule in
 * the patch, the upcoming weekly classes (today, KST, to the end of the term) are made to
 * match it: classes whose time did not change keep their row, others are added or removed.
 * Classes already held keep the time they were held at. A new name or room reaches the
 * class events too (see update_course_and_classes in 0067).
 *
 * Because the course and its events change together, a failure changes neither, and saving
 * the same values again retries the whole edit. Two saves at once are serialized by a lock
 * on the course; if the schedule changed between reading it and saving, the rows are built
 * again from the newer course.
 */
export async function updateCourseWithClasses(opts: {
  ownerId: string;
  courseId: string;
  patch: CourseUpdate;
  now?: Date;
}): Promise<CourseEditResult> {
  const admin = getAdminSupabase();
  const from = kstDateKeyToIso(kstDateKey(opts.now ?? new Date()));
  const withSchedule = opts.patch.schedule !== undefined;

  for (let tries = 0; tries < 3; tries++) {
    let expectedSchedule: Json | null = null;
    let rows: Json | null = null;
    if (withSchedule) {
      const built = await buildUpcomingClassRows({ ...opts, from });
      if (!built) return { ok: false, reason: "failed" };
      if (built === "not_found") return { ok: false, reason: "not_found" };
      expectedSchedule = built.expectedSchedule;
      // The course sheet always sends the schedule. Resending the same weekly times must
      // not rebuild the classes, or a class moved or cancelled on the calendar comes back.
      if (!sameSchedule(built.expectedSchedule, opts.patch.schedule ?? null)) rows = built.rows;
    }
    const { data, error } = await admin.rpc("update_course_and_classes", {
      p_owner_id: opts.ownerId,
      p_course_id: opts.courseId,
      p_patch: JSON.parse(JSON.stringify(opts.patch)),
      p_expected_schedule: expectedSchedule,
      p_from: from,
      p_rows: rows,
    });
    if (error) {
      console.error("[courses] course edit failed", error.code);
      return { ok: false, reason: "failed" };
    }
    if (data === "not_found") return { ok: false, reason: "not_found" };
    if (data === "ok") return { ok: true };
  }
  return { ok: false, reason: "failed" };
}

/** The weekly class rows from `from` to the end of the term for the patched course. */
async function buildUpcomingClassRows(opts: {
  ownerId: string;
  courseId: string;
  patch: CourseUpdate;
  from: string;
}): Promise<{ expectedSchedule: Json | null; rows: Json } | "not_found" | null> {
  const admin = getAdminSupabase();
  const [courseResult, eventsResult] = await Promise.all([
    admin
      .from("courses")
      .select("name, location, schedule, term_start, term_end, semester_year, semester_term")
      .eq("id", opts.courseId)
      .eq("owner_id", opts.ownerId)
      .maybeSingle(),
    admin
      .from("events")
      .select("starts_at, source_material_id, reminder_minutes")
      .eq("owner_id", opts.ownerId)
      .eq("course_id", opts.courseId)
      .eq("kind", "class")
      .gte("starts_at", opts.from),
  ]);
  if (courseResult.error || eventsResult.error) return null;
  const course = courseResult.data;
  if (!course) return "not_found";
  const existing = eventsResult.data ?? [];

  const location =
    opts.patch.location !== undefined ? (opts.patch.location ?? null) : course.location;
  const schedule = opts.patch.schedule ?? [];
  const bounds = termBounds(course);
  const termStart = new Date(`${bounds.termStart}T00:00:00+09:00`);
  const termEnd = new Date(`${bounds.termEnd}T23:59:59+09:00`);
  const fromMs = Date.parse(opts.from);

  // A class added at a new time takes the reminder its weekday's classes shared, if any.
  // Classes whose time stays the same keep their own row, so their reminder is not touched.
  const remindersByWeekday = new Map<string, Set<number | null>>();
  for (const event of existing) {
    const weekday = KST_WEEKDAY[new Date(Date.parse(event.starts_at) + 9 * 3_600_000).getUTCDay()];
    const set = remindersByWeekday.get(weekday) ?? new Set();
    set.add(event.reminder_minutes);
    remindersByWeekday.set(weekday, set);
  }
  // The timetable file the classes came from: a later timetable replace finds them by it.
  const sourceMaterialId = existing.find((event) => event.source_material_id)?.source_material_id;

  const slots = (Array.isArray(schedule) ? schedule : [])
    .map((value) => (typeof value === "string" ? parseScheduleString(value) : null))
    .filter((slot) => slot !== null);
  const seen = new Set<string>();
  const rows = slots.flatMap((slot) => {
    const weekly: TimetableSlotT = {
      weekday: slot.weekday,
      startTime: slot.startLabel,
      endTime: slot.endLabel,
      location: slot.location ?? null,
    };
    const reminders = remindersByWeekday.get(slot.weekday);
    const reminder = reminders?.size === 1 ? [...reminders][0] : null;
    return expandWeekly(weekly, termStart, termEnd)
      .filter(({ startsAt, endsAt }) => {
        // Two slots with the same time would otherwise put every class on the calendar twice.
        const key = `${startsAt.toISOString()}|${endsAt.toISOString()}`;
        if (startsAt.getTime() < fromMs || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map(({ startsAt, endsAt }) => ({
        starts_at: startsAt.toISOString(),
        ends_at: endsAt.toISOString(),
        notes: slot.location ?? location ?? null,
        source_material_id: sourceMaterialId ?? null,
        reminder_minutes: reminder,
      }));
  });
  return { expectedSchedule: course.schedule, rows };
}

function sameSchedule(current: Json | null, next: Json | null): boolean {
  const list = (value: Json | null) => (Array.isArray(value) ? value : []);
  return JSON.stringify(list(current)) === JSON.stringify(list(next));
}

/** The term a course's classes run in: its stored dates, else its semester, else the current one. */
function termBounds(course: {
  term_start: string | null;
  term_end: string | null;
  semester_year: number | null;
  semester_term: string | null;
}): { termStart: string; termEnd: string } {
  if (course.term_start && course.term_end) {
    return { termStart: course.term_start, termEnd: course.term_end };
  }
  const label = course.semester_term ? TERM_LABEL[course.semester_term] : null;
  return resolveTermBounds(course.semester_year, label ?? null);
}
