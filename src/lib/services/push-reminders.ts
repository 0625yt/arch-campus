import "server-only";
import { assignmentProjectHref } from "@/lib/format-event";
import { sendReminderPush } from "@/lib/push";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/types";

type Delivery = Database["public"]["Tables"]["push_reminder_deliveries"]["Row"];

async function finish(delivery: Delivery, outcome: "sent" | "retry" | "failed") {
  const { data, error } = await getAdminSupabase().rpc("finish_push_reminder", {
    p_id: delivery.id,
    p_owner_id: delivery.owner_id,
    p_lease_token: delivery.lease_token as string,
    p_outcome: outcome,
  });
  if (error || !data) throw new Error("Could not settle push delivery");
}

type Counts = { sent: number; retried: number; closed: number };

/**
 * The worker runs once a minute, and one claim hands out at most 5 deliveries and creates at
 * most 100. Claiming only once per run let a busy minute (50 or more people with a 9 o'clock
 * reminder) fall behind until the 10-minute window closed and the rest were dropped. So a run
 * keeps claiming until nothing is due or its time budget is spent, and sends each batch at
 * once rather than one by one.
 */
const RUN_BUDGET_MS = 40_000;
const MAX_BATCHES = 200;

export async function dispatchPushReminders(ownerId?: string, budgetMs = RUN_BUDGET_MS) {
  const admin = getAdminSupabase();
  const counts: Counts = { sent: 0, retried: 0, closed: 0 };
  const deadline = Date.now() + budgetMs;
  for (let batch = 0; batch < MAX_BATCHES; batch++) {
    const { data, error } = await admin.rpc("claim_push_reminders", {
      p_owner_id: ownerId ?? null,
    });
    if (error) throw new Error("Could not claim push deliveries");
    if (data.length === 0) break;
    const settled = await Promise.allSettled(data.map((delivery) => deliver(delivery, counts)));
    // A delivery that could not be settled stays leased and is retried after its lease ends.
    if (settled.some((outcome) => outcome.status === "rejected")) {
      throw new Error("Could not settle push delivery");
    }
    if (Date.now() >= deadline) break;
  }
  return counts;
}

async function deliver(delivery: Delivery, counts: Counts) {
  const admin = getAdminSupabase();
  // Recheck edits, deletion and consent immediately before making an external request.
  const [eventResult, subscriptionResult] = await Promise.all([
    admin
      .from("events")
      .select("starts_at, reminder_minutes, confirmed, recurrence_rule, assignment_project_id")
      .eq("id", delivery.event_id)
      .eq("owner_id", delivery.owner_id)
      .maybeSingle(),
    admin
      .from("push_subscriptions")
      .select("endpoint, p256dh, auth")
      .eq("id", delivery.subscription_id)
      .eq("owner_id", delivery.owner_id)
      .maybeSingle(),
  ]);
  if (eventResult.error || subscriptionResult.error) {
    await finish(delivery, "retry");
    counts.retried++;
    return;
  }
  const event = eventResult.data;
  const subscription = subscriptionResult.data;
  if (
    !event ||
    !subscription ||
    !event.confirmed ||
    event.recurrence_rule ||
    Date.parse(event.starts_at) !== Date.parse(delivery.starts_at) ||
    event.reminder_minutes !== delivery.reminder_minutes ||
    Date.parse(delivery.due_at) < Date.now() - 600_000
  ) {
    // Deletion cascades may already have removed the leased delivery.
    if (event && subscription) await finish(delivery, "failed");
    counts.closed++;
    return;
  }
  try {
    await sendReminderPush(
      subscription,
      delivery.id,
      event.assignment_project_id ? assignmentProjectHref(event.assignment_project_id) : undefined,
    );
  } catch (error) {
    const status =
      typeof error === "object" && error !== null && "statusCode" in error
        ? Number(error.statusCode)
        : 0;
    if (status === 404 || status === 410) {
      const { error: removeError } = await admin
        .from("push_subscriptions")
        .delete()
        .eq("id", delivery.subscription_id)
        .eq("owner_id", delivery.owner_id);
      if (removeError) throw new Error("Could not remove expired push subscription");
      counts.closed++;
    } else {
      const retry = status === 0 || status === 429 || status >= 500;
      await finish(delivery, retry ? "retry" : "failed");
      if (retry) counts.retried++;
      else counts.closed++;
    }
    return;
  }
  // Settlement failures must not be confused with a rejected provider request.
  await finish(delivery, "sent");
  counts.sent++;
}
