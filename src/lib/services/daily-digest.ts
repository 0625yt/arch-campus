import "server-only";
import { todaySlots } from "@/app/dashboard/home-model";
import { inferAcademicTerm } from "@/lib/academic";
import { buildDigestBody, buildReviewNudgeBody, DIGEST_DEADLINE_DAYS } from "@/lib/daily-digest";
import { DAILY_MEMORY_LIMIT } from "@/lib/daily-review";
import { addDaysToDateKey, dateKeyToDayNumber, kstDateKey, kstDateKeyToIso } from "@/lib/kst";
import { sendDigestPush } from "@/lib/push";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/types";

type Delivery = Database["public"]["Tables"]["daily_digest_deliveries"]["Row"];
type Outcome = "sent" | "skipped" | "retry" | "failed";

/** True when the error means migration 0059 is not applied yet. */
export function isMissingDigestSchema(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "42883" ||
    error.code === "PGRST202" ||
    error.code === "PGRST205"
  );
}

async function finish(delivery: Delivery, outcome: Outcome) {
  const { data, error } = await getAdminSupabase().rpc("finish_daily_digest", {
    p_id: delivery.id,
    p_owner_id: delivery.owner_id,
    p_lease_token: delivery.lease_token as string,
    p_outcome: outcome,
  });
  if (error || !data) throw new Error("Could not settle digest delivery");
}

/** Counts for one owner's morning line. Throws on read errors so the delivery retries. */
export async function loadDigestInput(ownerId: string, now = new Date()) {
  const admin = getAdminSupabase();
  const todayKey = kstDateKey(now);
  const endOfToday = kstDateKeyToIso(addDaysToDateKey(todayKey, 1));
  const windowEnd = kstDateKeyToIso(addDaysToDateKey(todayKey, DIGEST_DEADLINE_DAYS + 1));
  const startOfToday = kstDateKeyToIso(todayKey);
  // inferAcademicTerm reads local calendar fields; shift so the server (UTC) sees the KST date.
  const term = inferAcademicTerm(new Date(now.getTime() + 9 * 60 * 60 * 1000));

  const [reviews, events, courses] = await Promise.all([
    admin
      .from("review_cards")
      .select("quiz_id", { count: "exact", head: true })
      .eq("owner_id", ownerId)
      .lt("due_at", endOfToday),
    admin
      .from("events")
      .select("kind, starts_at, ends_at")
      .eq("owner_id", ownerId)
      .eq("confirmed", true)
      .in("kind", ["exam", "assignment", "presentation"])
      // Assignments are due at ends_at, so fetch by either end of the event.
      .or(
        `and(starts_at.gte.${startOfToday},starts_at.lt.${windowEnd}),and(ends_at.gte.${startOfToday},ends_at.lt.${windowEnd})`,
      )
      .order("starts_at", { ascending: true })
      .limit(200),
    admin
      .from("courses")
      .select("id, name, professor, color, location, schedule, category")
      .eq("owner_id", ownerId)
      .eq("archived", false)
      .eq("category", "semester")
      .eq("semester_year", term.year)
      .eq("semester_term", term.term),
  ]);
  if (reviews.error || events.error || courses.error) throw new Error("Could not read digest");

  const todayDay = dateKeyToDayNumber(todayKey);
  const deadlineDays: number[] = [];
  for (const event of events.data) {
    const target =
      event.kind === "assignment" ? (event.ends_at ?? event.starts_at) : event.starts_at;
    const days = dateKeyToDayNumber(kstDateKey(target)) - todayDay;
    if (days >= 0 && days <= DIGEST_DEADLINE_DAYS) deadlineDays.push(days);
  }
  const slots = todaySlots(
    courses.data.map((course) => ({
      ...course,
      schedule: Array.isArray(course.schedule) ? (course.schedule as string[]) : null,
    })),
    now,
  );
  return {
    // The app deals at most this many a day, so the line does not promise more.
    dueReviews: Math.min(reviews.count ?? 0, DAILY_MEMORY_LIMIT),
    deadlineDays,
    firstClassMinute: slots[0]?.startMinute ?? null,
  };
}

/** Cards still due right now: reviewing one moves its due time past today. */
export async function loadLeftReviews(ownerId: string, now = new Date()) {
  const { count, error } = await getAdminSupabase()
    .from("review_cards")
    .select("quiz_id", { count: "exact", head: true })
    .eq("owner_id", ownerId)
    .lt("due_at", now.toISOString());
  if (error) throw new Error("Could not read review count");
  return Math.min(count ?? 0, DAILY_MEMORY_LIMIT);
}

/** Sends due morning lines and evening review nudges. Zero counts before 0059 is applied. */
export async function dispatchDailyDigests(ownerId?: string) {
  const admin = getAdminSupabase();
  const counts = { sent: 0, skipped: 0, retried: 0, closed: 0 };
  const { data, error } = await admin.rpc("claim_daily_digests", { p_owner_id: ownerId ?? null });
  if (error) {
    if (isMissingDigestSchema(error)) return counts;
    throw new Error("Could not claim digest deliveries");
  }
  // Each owner's line is read once; pushes run together so a slow provider cannot
  // spend the route's time budget one 5-second timeout at a time.
  const bodies = new Map<string, Promise<string | null>>();
  const bodyFor = (owner: string, kind: Delivery["kind"]) => {
    const key = `${kind}:${owner}`;
    let body = bodies.get(key);
    if (!body) {
      body =
        kind === "review"
          ? loadLeftReviews(owner).then(buildReviewNudgeBody)
          : loadDigestInput(owner).then(buildDigestBody);
      bodies.set(key, body);
    }
    return body;
  };
  const outcomes = await Promise.all(
    data.map((delivery) =>
      // Rows claimed by the pre-0074 function carry no kind: they are morning lines.
      settleDelivery(delivery, () => bodyFor(delivery.owner_id, delivery.kind ?? "morning")),
    ),
  );
  for (const outcome of outcomes) counts[outcome]++;
  return counts;
}

async function settleDelivery(
  delivery: Delivery,
  body: () => Promise<string | null>,
): Promise<"sent" | "skipped" | "retried" | "closed"> {
  const admin = getAdminSupabase();
  const { data: subscription, error: subscriptionError } = await admin
    .from("push_subscriptions")
    .select("endpoint, p256dh, auth")
    .eq("id", delivery.subscription_id)
    .eq("owner_id", delivery.owner_id)
    .maybeSingle();
  if (subscriptionError) {
    await finish(delivery, "retry");
    return "retried";
  }
  if (!subscription) return "closed";
  let line: string | null;
  try {
    line = await body();
  } catch {
    await finish(delivery, "retry");
    return "retried";
  }
  // Nothing to review and nothing due: an empty push only teaches people to block us.
  if (!line) {
    await finish(delivery, "skipped");
    return "skipped";
  }
  try {
    await sendDigestPush(subscription, delivery.id, line, delivery.kind ?? "morning");
  } catch (sendError) {
    const status =
      typeof sendError === "object" && sendError !== null && "statusCode" in sendError
        ? Number(sendError.statusCode)
        : 0;
    if (status === 404 || status === 410) {
      const { error: removeError } = await admin
        .from("push_subscriptions")
        .delete()
        .eq("id", delivery.subscription_id)
        .eq("owner_id", delivery.owner_id);
      if (removeError) throw new Error("Could not remove expired push subscription");
      return "closed";
    }
    const retry = status === 0 || status === 429 || status >= 500;
    await finish(delivery, retry ? "retry" : "failed");
    return retry ? "retried" : "closed";
  }
  await finish(delivery, "sent");
  return "sent";
}
