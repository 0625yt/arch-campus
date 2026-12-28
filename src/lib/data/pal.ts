import "server-only";
import { cache } from "react";
import { type SemesterCourse, todaySlots } from "@/app/dashboard/home-model";
import { inferAcademicTerm } from "@/lib/academic";
import { effectiveCourseTermEnd } from "@/lib/course-term";
import { addDaysToDateKey, kstDateKey, kstDateKeyToIso } from "@/lib/kst";
import { type Pal, type PalDay, parsePal } from "@/lib/pal";
import { classesOn, readPalDay, reviewStreak, STREAK_LOOKBACK } from "@/lib/pal-day";
import { logServerError } from "@/lib/server-log";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { listEventsBetween } from "./events";

/**
 * The stored pal, or null when the student has not made one. Owner-scoped admin read, once per
 * request: the layout, its icons and the page all ask.
 */
export const getPal = cache(async (ownerId: string): Promise<Pal | null> => {
  const { data, error } = await getAdminSupabase()
    .from("profiles")
    .select("pal")
    .eq("id", ownerId)
    .maybeSingle();
  if (error || !data?.pal) return null;
  return parsePal(data.pal);
});

export async function savePal(ownerId: string, pal: Pal): Promise<boolean> {
  const { error } = await getAdminSupabase()
    .from("profiles")
    .upsert({ id: ownerId, pal: { ...pal } }, { onConflict: "id" });
  if (error) logServerError("[pal] save failed", error.message);
  return !error;
}

/** Today in the weekly timetable of the courses whose term is running now. */
async function weeklyClasses(ownerId: string, now: Date) {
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

/** Days in a row with a review, today included. One count per day, so nothing is cut off. */
async function readStreak(ownerId: string, today: string): Promise<number> {
  const back = Array.from({ length: STREAK_LOOKBACK }, (_, i) => addDaysToDateKey(today, -1 - i));
  const counts = await Promise.all(back.map((key) => countReviews(ownerId, key)));
  return reviewStreak(new Set([today, ...back.filter((_, i) => counts[i] > 0)]), today);
}

async function countReviews(ownerId: string, dateKey: string): Promise<number> {
  const { count, error } = await getAdminSupabase()
    .from("review_logs")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", ownerId)
    .gte("reviewed_at", kstDateKeyToIso(dateKey))
    .lt("reviewed_at", kstDateKeyToIso(addDaysToDateKey(dateKey, 1)));
  if (error) throw new Error("pal: reviews read failed", { cause: error });
  return count ?? 0;
}

/**
 * The face the student's day puts on the pal. Null when nothing stands out or a read failed, so
 * the pal keeps its chosen face instead of claiming something about the day that may be wrong.
 */
export async function getPalDay(ownerId: string, now = new Date()): Promise<PalDay | null> {
  const today = kstDateKey(now);
  try {
    const [weekly, events, reviews, due] = await Promise.all([
      weeklyClasses(ownerId, now),
      listEventsBetween({
        ownerId,
        // A week on both sides, to see which courses keep their classes on the calendar.
        fromIso: kstDateKeyToIso(addDaysToDateKey(today, -7)),
        toIso: kstDateKeyToIso(addDaysToDateKey(today, 8)),
      }),
      countReviews(ownerId, today),
      getAdminSupabase()
        .from("review_cards")
        .select("id", { count: "exact", head: true })
        .eq("owner_id", ownerId)
        .lte("due_at", now.toISOString()),
    ]);
    if (due.error) throw new Error("pal: due cards read failed", { cause: due.error });
    const slots = classesOn(today, weekly, events);
    const input = { now, slots, events, reviewedToday: reviews > 0, dueNow: due.count ?? 0 };
    const day = readPalDay({ ...input, streak: 0 });
    // Only a quiet day can turn into a review streak, so count back through the days only then.
    if (reviews === 0 || (day && day.face !== "sleepy")) return day;
    return readPalDay({ ...input, streak: await readStreak(ownerId, today) });
  } catch (error) {
    logServerError("[pal] day read failed", error instanceof Error ? error.message : String(error));
    return null;
  }
}
