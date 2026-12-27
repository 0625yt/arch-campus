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
  const since = new Date(now.getTime() - 40 * DAY_MS).toISOString();
  const [recordings, reviews, deadlines, progress] = await Promise.all([
    admin
      .from("lecture_recordings")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", ownerId),
    admin
      .from("review_logs")
      .select("reviewed_at")
      .eq("owner_id", ownerId)
      .gte("reviewed_at", since)
      .limit(5000),
    admin
      .from("events")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", ownerId)
      .in("kind", DEADLINE_KINDS)
      .lt("starts_at", now.toISOString()),
    (progressRead ?? getStudyProgress(ownerId)).catch(() => ({})),
  ]);
  const days = new Set((reviews.data ?? []).map((row) => kstDateKey(row.reviewed_at)));
  // Same rule as the arch the student sees, so "다 쌓음" and the cap always agree.
  const finishedArches = Object.entries(progress).filter(
    ([courseId, p]) => archStage(courseId, p) === 4,
  ).length;
  return {
    recordings: recordings.error ? 0 : (recordings.count ?? 0),
    finishedArches,
    reviewStreak: reviews.error ? 0 : reviewStreak(days, kstDateKey(now)),
    pastDeadlines: deadlines.error ? 0 : (deadlines.count ?? 0),
  };
}

export async function getEarnedRewards(ownerId: string): Promise<Set<PalReward>> {
  return earnedRewards(await getPalStats(ownerId));
}

/** What the day says for the auto face. Null when it cannot be read, so the chosen face stays. */
export async function getPalDay(ownerId: string, now = new Date()): Promise<PalDay | null> {
  const admin = getAdminSupabase();
  const todayStart = new Date(`${kstDateKey(now)}T00:00:00+09:00`).toISOString();
  const [soon, reviewedToday, due] = await Promise.all([
    admin
      .from("events")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", ownerId)
      .in("kind", DEADLINE_KINDS)
      .gte("starts_at", now.toISOString())
      .lt("starts_at", new Date(now.getTime() + DAY_MS).toISOString()),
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
