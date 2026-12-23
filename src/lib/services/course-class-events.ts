import "server-only";
import { expandWeekly } from "@/lib/class-weeks";
import { kstDateKey, kstDateKeyToIso } from "@/lib/kst";
import type { TimetableSlotT } from "@/lib/schemas";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { parseScheduleString } from "@/lib/timetable-grid";
import { resolveTermBounds } from "@/lib/timetable-validation";

type Admin = ReturnType<typeof getAdminSupabase>;

const TERM_LABEL: Record<string, string> = {
  spring: "1학기",
  summer: "여름학기",
  fall: "2학기",
  winter: "겨울학기",
};

/**
 * The calendar reads class times from `events`, not from `courses.schedule`. Editing a
 * course's times, name or room used to change only the course, so the calendar kept the old
 * class times. This brings the course's class events in line after such an edit:
 *
 *   - name: every class event of the course gets the new title.
 *   - schedule: class events from today (KST) on are replaced by the new weekly times up to
 *     the end of the term. Classes already held keep the time they were held at.
 *   - room only: class events from today on that showed the old room show the new one.
 *
 * New events are written before old ones are removed, so a failure leaves the old times
 * on the calendar instead of none. Returns an error message, or null when done.
 */
export async function syncCourseClassEvents(opts: {
  ownerId: string;
  courseId: string;
  previous: { name: string; location: string | null };
  changed: { name: boolean; schedule: boolean; location: boolean };
  now?: Date;
}): Promise<string | null> {
  const admin = getAdminSupabase();
  const now = opts.now ?? new Date();
  const { data: course, error } = await admin
    .from("courses")
    .select("name, location, schedule, term_start, term_end, semester_year, semester_term")
    .eq("id", opts.courseId)
    .eq("owner_id", opts.ownerId)
    .maybeSingle();
  if (error || !course) return "course unavailable";

  if (opts.changed.name && course.name !== opts.previous.name) {
    const { error: renameError } = await admin
      .from("events")
      .update({ title: course.name })
      .eq("owner_id", opts.ownerId)
      .eq("course_id", opts.courseId)
      .eq("kind", "class");
    if (renameError) return "rename failed";
  }

  const todayStart = kstDateKeyToIso(kstDateKey(now));
  if (opts.changed.schedule) {
    return replaceUpcomingClasses(admin, {
      ownerId: opts.ownerId,
      courseId: opts.courseId,
      course,
      from: todayStart,
    });
  }

  if (opts.changed.location && course.location !== opts.previous.location) {
    let query = admin
      .from("events")
      .update({ notes: course.location })
      .eq("owner_id", opts.ownerId)
      .eq("course_id", opts.courseId)
      .eq("kind", "class")
      .gte("starts_at", todayStart);
    query =
      opts.previous.location === null
        ? query.is("notes", null)
        : query.eq("notes", opts.previous.location);
    const { error: roomError } = await query;
    if (roomError) return "room update failed";
  }
  return null;
}

async function replaceUpcomingClasses(
  admin: Admin,
  opts: {
    ownerId: string;
    courseId: string;
    from: string;
    course: {
      name: string;
      location: string | null;
      schedule: unknown;
      term_start: string | null;
      term_end: string | null;
      semester_year: number | null;
      semester_term: string | null;
    };
  },
): Promise<string | null> {
  const { course } = opts;
  const { data: existing, error: readError } = await admin
    .from("events")
    .select("id, source_material_id, reminder_minutes")
    .eq("owner_id", opts.ownerId)
    .eq("course_id", opts.courseId)
    .eq("kind", "class")
    .gte("starts_at", opts.from);
  if (readError) return "class events unavailable";

  const bounds = termBounds(course);
  const termStart = new Date(`${bounds.termStart}T00:00:00+09:00`);
  const termEnd = new Date(`${bounds.termEnd}T23:59:59+09:00`);
  const fromMs = Date.parse(opts.from);
  // Keep what the old class events carried that the schedule string does not: the timetable
  // file they came from (a later timetable replace finds them by it) and one shared reminder.
  const sourceMaterialId = existing?.find((event) => event.source_material_id)?.source_material_id;
  const reminders = new Set((existing ?? []).map((event) => event.reminder_minutes));
  const reminderMinutes = reminders.size === 1 ? [...reminders][0] : null;

  const slots = (Array.isArray(course.schedule) ? course.schedule : [])
    .map((value) => (typeof value === "string" ? parseScheduleString(value) : null))
    .filter((slot) => slot !== null);
  const rows = slots.flatMap((slot) => {
    const weekly: TimetableSlotT = {
      weekday: slot.weekday,
      startTime: slot.startLabel,
      endTime: slot.endLabel,
      location: slot.location ?? null,
    };
    return expandWeekly(weekly, termStart, termEnd)
      .filter(({ startsAt }) => startsAt.getTime() >= fromMs)
      .map(({ startsAt, endsAt }) => ({
        owner_id: opts.ownerId,
        course_id: opts.courseId,
        source_material_id: sourceMaterialId ?? null,
        kind: "class" as const,
        title: course.name,
        notes: slot.location ?? course.location ?? null,
        starts_at: startsAt.toISOString(),
        ends_at: endsAt.toISOString(),
        all_day: false,
        confidence: 1,
        confirmed: true,
        reminder_minutes: reminderMinutes ?? null,
      }));
  });

  const inserted: string[] = [];
  for (let index = 0; index < rows.length; index += 200) {
    const { data, error } = await admin
      .from("events")
      .insert(rows.slice(index, index + 200))
      .select("id");
    if (error) {
      await deleteIds(admin, opts.ownerId, inserted);
      return "class events insert failed";
    }
    inserted.push(...(data ?? []).map((event) => event.id));
  }
  const removeError = await deleteIds(
    admin,
    opts.ownerId,
    (existing ?? []).map((event) => event.id),
  );
  if (removeError) {
    await deleteIds(admin, opts.ownerId, inserted);
    return "old class events delete failed";
  }
  return null;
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

async function deleteIds(admin: Admin, ownerId: string, ids: string[]): Promise<string | null> {
  for (let index = 0; index < ids.length; index += 200) {
    const { error } = await admin
      .from("events")
      .delete()
      .eq("owner_id", ownerId)
      .in("id", ids.slice(index, index + 200));
    if (error) return error.message;
  }
  return null;
}
