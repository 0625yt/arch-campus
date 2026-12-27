import "server-only";
import { type SemesterCourse, todaySlots } from "@/app/dashboard/home-model";
import { inferAcademicTerm } from "@/lib/academic";
import { effectiveCourseTermEnd } from "@/lib/course-term";
import { addDaysToDateKey, kstDateKey, kstDateKeyToIso } from "@/lib/kst";
import { type Pal, type PalDay, parsePal } from "@/lib/pal";
import { readPalDay, reviewStreak } from "@/lib/pal-day";
import { logServerError } from "@/lib/server-log";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { listEventsBetween } from "./events";

/** The flame says how many days in a row, so look back far enough to be worth saying. */
const STREAK_LOOKBACK = 14;

/** The stored pal, or null when the student has not made one. Owner-scoped admin read. */
export async function getPal(ownerId: string): Promise<Pal | null> {
  const { data, error } = await getAdminSupabase()
    .from("profiles")
    .select("pal")
    .eq("id", ownerId)
    .maybeSingle();
  if (error || !data?.pal) return null;
  return parsePal(data.pal);
}

export async function savePal(ownerId: string, pal: Pal): Promise<boolean> {
  const { error } = await getAdminSupabase()
    .from("profiles")
    .upsert({ id: ownerId, pal: { ...pal } }, { onConflict: "id" });
  if (error) logServerError("[pal] save failed", error.message);
  return !error;
}

/** Today's classes, from the timetable of courses whose term is running now. */
async function classesToday(ownerId: string, now: Date) {
  const term = inferAcademicTerm(now);
  const { data, error } = await getAdminSupabase()
    .from("courses")
    .select("id, name, professor, color, schedule, term_start, term_end")
    .eq("owner_id", ownerId)
    .eq("category", "semester")
    .eq("archived", false)
    .eq("semester_year", term.year)
    .eq("semester_term", term.term);
  if (error) throw new Error("pal: courses read failed", { cause: error });
  const today = kstDateKey(now);
  const running = (data ?? []).filter((course) => {
    const end = effectiveCourseTermEnd(course.term_start, course.term_end);
    return (!course.term_start || course.term_start <= today) && (!end || end >= today);
  });
  const courses: SemesterCourse[] = running.map((course) => ({
    id: course.id,
    name: course.name,
    professor: course.professor,
    color: course.color,
    schedule: Array.isArray(course.schedule)
      ? course.schedule.filter((slot): slot is string => typeof slot === "string")
      : null,
  }));
  return todaySlots(courses, now);
}

/**
 * Korean days among the last two weeks with at least one review. One count per day, so a student
 * with thousands of reviews is read as exactly as one with a few.
 */
async function reviewDays(ownerId: string, now: Date): Promise<Set<string>> {
  const admin = getAdminSupabase();
  const today = kstDateKey(now);
  const keys = Array.from({ length: STREAK_LOOKBACK }, (_, back) => addDaysToDateKey(today, -back));
  const counts = await Promise.all(
    keys.map((key) =>
      admin
        .from("review_logs")
        .select("id", { count: "exact", head: true })
        .eq("owner_id", ownerId)
        .gte("reviewed_at", kstDateKeyToIso(key))
        .lt("reviewed_at", kstDateKeyToIso(addDaysToDateKey(key, 1))),
    ),
  );
  const failed = counts.find((result) => result.error);
  if (failed) throw new Error("pal: reviews read failed", { cause: failed.error });
  return new Set(keys.filter((_, i) => (counts[i].count ?? 0) > 0));
}

/**
 * What the student's day turns the pal into. Null when nothing stands out or a read failed, so
 * the pal keeps its chosen form instead of claiming something about the day that may be wrong.
 */
export async function getPalDay(ownerId: string, now = new Date()): Promise<PalDay | null> {
  const today = kstDateKey(now);
  try {
    const [slots, events, days, due] = await Promise.all([
      classesToday(ownerId, now),
      listEventsBetween({
        ownerId,
        fromIso: kstDateKeyToIso(today),
        toIso: kstDateKeyToIso(addDaysToDateKey(today, 4)),
      }),
      reviewDays(ownerId, now),
      getAdminSupabase()
        .from("review_cards")
        .select("id", { count: "exact", head: true })
        .eq("owner_id", ownerId)
        .lte("due_at", now.toISOString()),
    ]);
    if (due.error) throw new Error("pal: due cards read failed", { cause: due.error });
    return readPalDay({
      now,
      slots,
      events,
      reviewedToday: days.has(today),
      dueNow: due.count ?? 0,
      streak: reviewStreak(days, today),
    });
  } catch (error) {
    logServerError("[pal] day read failed", error instanceof Error ? error.message : String(error));
    return null;
  }
}
