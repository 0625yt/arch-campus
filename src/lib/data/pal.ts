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
  const [recordings, past, days, progress] = await Promise.all([
    // A row exists before its audio is uploaded; only a saved recording counts.
    admin
      .from("lecture_recordings")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", ownerId)
      .in("status", ["processing", "ready"]),
    // A deadline is over at its end when it has one (a multi-day all-day item ends at 23:59 KST
    // of its last day); otherwise at its time, or after its Korean day for an all-day item.
    admin
      .from("events")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", ownerId)
      .in("kind", DEADLINE_KINDS)
      .or(
        [
          `ends_at.lt.${now.toISOString()}`,
          `and(ends_at.is.null,all_day.eq.false,starts_at.lt.${now.toISOString()})`,
          `and(ends_at.is.null,all_day.eq.true,starts_at.lt.${todayStart})`,
        ].join(","),
      ),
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
    pastDeadlines: past.error ? 0 : (past.count ?? 0),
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
  const inADay = new Date(now.getTime() + DAY_MS).toISOString();
  const twoDays = new Date(new Date(todayStart).getTime() + 2 * DAY_MS).toISOString();
  const [soon, reviewedToday, due] = await Promise.all([
    // Due within a day: a timed item by its time, an all-day item by its end, or an all-day
    // item without one that falls today or tomorrow.
    admin
      .from("events")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", ownerId)
      .in("kind", DEADLINE_KINDS)
      .or(
        [
          `and(all_day.eq.false,starts_at.gte.${now.toISOString()},starts_at.lt.${inADay})`,
          `and(all_day.eq.true,ends_at.gte.${now.toISOString()},ends_at.lt.${inADay})`,
          `and(all_day.eq.true,ends_at.is.null,starts_at.gte.${todayStart},starts_at.lt.${twoDays})`,
        ].join(","),
      ),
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
  if (soon.error || reviewedToday.error || due.error) return null;
  return {
    hour: kstParts(now).hour,
    deadlineSoon: (soon.count ?? 0) > 0,
    doneToday: (reviewedToday.count ?? 0) > 0 && (due.count ?? 0) === 0,
  };
}
