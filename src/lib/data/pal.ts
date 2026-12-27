import "server-only";
import { archStage } from "@/lib/course-arch";
import { kstDateKey, kstParts } from "@/lib/kst";
import {
  earnedRewards,
  type Pal,
  type PalDay,
  type PalReward,
  type PalStats,
  parsePal,
  reviewStreak,
} from "@/lib/pal";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getStudyProgress } from "./study-progress";

const DEADLINE_KINDS = ["assignment", "presentation", "exam"] as const;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Reviews in a row that earn the books. */
const STREAK_DAYS = 7;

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
  return !error;
}

/** Counts behind the rewards. A failed read counts as zero: a reward shows later, never wrongly. */
export async function getPalStats(
  ownerId: string,
  now = new Date(),
  /** Pass the study counts when the page already reads them. */
  progressRead?: ReturnType<typeof getStudyProgress>,
): Promise<PalStats> {
  const admin = getAdminSupabase();
  const todayStart = kstDayStartIso(now, 0);
  const [recordings, timed, allDay, days, progress] = await Promise.all([
    // A row exists before its audio is uploaded; only a saved recording counts.
    admin
      .from("lecture_recordings")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", ownerId)
      .in("status", ["processing", "ready"]),
    admin
      .from("events")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", ownerId)
      .in("kind", DEADLINE_KINDS)
      .eq("all_day", false)
      .lt("starts_at", now.toISOString()),
    // An all-day deadline lasts until its Korean day is over.
    admin
      .from("events")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", ownerId)
      .in("kind", DEADLINE_KINDS)
      .eq("all_day", true)
      .lt("starts_at", todayStart),
    reviewDays(ownerId, now),
    (progressRead ?? getStudyProgress(ownerId)).catch(() => ({})),
  ]);
  // Same rule as the arch the student sees, so "다 쌓음" and the cap always agree.
  const finishedArches = Object.entries(progress).filter(
    ([courseId, p]) => archStage(courseId, p) === 4,
  ).length;
  return {
    recordings: recordings.error ? 0 : (recordings.count ?? 0),
    finishedArches,
    reviewStreak: reviewStreak(days, kstDateKey(now)),
    pastDeadlines: timed.error || allDay.error ? 0 : (timed.count ?? 0) + (allDay.count ?? 0),
  };
}

/** Start of the Korean day `back` days before `now`, as an ISO instant. */
function kstDayStartIso(now: Date, back: number): string {
  const start = new Date(`${kstDateKey(now)}T00:00:00+09:00`);
  start.setTime(start.getTime() - back * DAY_MS);
  return start.toISOString();
}

/**
 * Korean days among the last eight with at least one review. One count per day, so a student
 * with thousands of reviews is read as exactly as one with a few.
 */
async function reviewDays(ownerId: string, now: Date): Promise<Set<string>> {
  const admin = getAdminSupabase();
  const counts = await Promise.all(
    Array.from({ length: STREAK_DAYS + 1 }, (_, back) =>
      admin
        .from("review_logs")
        .select("id", { count: "exact", head: true })
        .eq("owner_id", ownerId)
        .gte("reviewed_at", kstDayStartIso(now, back))
        .lt("reviewed_at", back === 0 ? now.toISOString() : kstDayStartIso(now, back - 1)),
    ),
  );
  const days = new Set<string>();
  counts.forEach((result, back) => {
    if (!result.error && (result.count ?? 0) > 0)
      days.add(kstDateKey(new Date(now.getTime() - back * DAY_MS)));
  });
  return days;
}

export async function getEarnedRewards(ownerId: string): Promise<Set<PalReward>> {
  return earnedRewards(await getPalStats(ownerId));
}

/** What the day says for the auto face. Null when it cannot be read, so the chosen face stays. */
export async function getPalDay(ownerId: string, now = new Date()): Promise<PalDay | null> {
  const admin = getAdminSupabase();
  const todayStart = kstDayStartIso(now, 0);
  const [soon, soonAllDay, reviewedToday, due] = await Promise.all([
    admin
      .from("events")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", ownerId)
      .in("kind", DEADLINE_KINDS)
      .eq("all_day", false)
      .gte("starts_at", now.toISOString())
      .lt("starts_at", new Date(now.getTime() + DAY_MS).toISOString()),
    // All-day deadlines today or tomorrow (Korean days).
    admin
      .from("events")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", ownerId)
      .in("kind", DEADLINE_KINDS)
      .eq("all_day", true)
      .gte("starts_at", todayStart)
      .lt("starts_at", new Date(new Date(todayStart).getTime() + 2 * DAY_MS).toISOString()),
    admin
      .from("review_logs")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", ownerId)
      .gte("reviewed_at", todayStart),
    admin
      .from("review_cards")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", ownerId)
      .lte("due_at", now.toISOString()),
  ]);
  if (soon.error || soonAllDay.error || reviewedToday.error || due.error) return null;
  return {
    hour: kstParts(now).hour,
    deadlineSoon: (soon.count ?? 0) + (soonAllDay.count ?? 0) > 0,
    doneToday: (reviewedToday.count ?? 0) > 0 && (due.count ?? 0) === 0,
  };
}
