import { KST_OFFSET_MS, kstParts } from "@/lib/kst";
import type { PlanId } from "@/lib/plans";

export interface AccountPlan {
  plan: PlanId;
  ownAi: boolean;
  /** Current allowance period. Free: the KST calendar month. Paid: from the day it was bought. */
  startsAt: string;
  resetsAt: string;
  dayStartsAt: string;
  dayResetsAt: string;
}

export interface AccountPlanRow {
  plan: "plus" | "max";
  own_ai: boolean;
  started_at: string;
  ends_at: string | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** `start` plus n months on the KST calendar; the 31st falls back to a shorter month's last day. */
function addKstMonths(start: Date, months: number): Date {
  const shifted = new Date(start.getTime() + KST_OFFSET_MS);
  const lastDay = new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth() + months + 1, 0),
  ).getUTCDate();
  return new Date(
    Date.UTC(
      shifted.getUTCFullYear(),
      shifted.getUTCMonth() + months,
      Math.min(shifted.getUTCDate(), lastDay),
      shifted.getUTCHours(),
      shifted.getUTCMinutes(),
      shifted.getUTCSeconds(),
      shifted.getUTCMilliseconds(),
    ) - KST_OFFSET_MS,
  );
}

/**
 * A paid allowance follows the billing month, so one payment never covers two calendar-month
 * allowances. After a plan ends the free allowance starts from that moment, not from the 1st.
 */
export function resolveAccountPlan(row: AccountPlanRow | null, now = new Date()): AccountPlan {
  const { year, month, day } = kstParts(now);
  const dayStart = Date.UTC(year, month - 1, day) - KST_OFFSET_MS;
  const today = {
    dayStartsAt: new Date(dayStart).toISOString(),
    dayResetsAt: new Date(dayStart + DAY_MS).toISOString(),
  };
  const started = row ? new Date(row.started_at) : null;
  const ended = row?.ends_at ? new Date(row.ends_at) : null;

  if (row && started && started <= now && (!ended || ended > now)) {
    const from = kstParts(started);
    let months = (year - from.year) * 12 + (month - from.month);
    if (addKstMonths(started, months) > now) months -= 1;
    const next = addKstMonths(started, months + 1);
    return {
      plan: row.plan,
      ownAi: row.own_ai,
      startsAt: addKstMonths(started, months).toISOString(),
      resetsAt: next.toISOString(),
      ...today,
    };
  }

  const monthStart = new Date(Date.UTC(year, month - 1, 1) - KST_OFFSET_MS);
  return {
    plan: "free",
    ownAi: false,
    startsAt: (ended && ended <= now && ended > monthStart ? ended : monthStart).toISOString(),
    resetsAt: new Date(Date.UTC(year, month, 1) - KST_OFFSET_MS).toISOString(),
    ...today,
  };
}
