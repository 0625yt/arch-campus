import "server-only";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { secondsUntilReset } from "@/lib/ai-budget";
import { kstParts } from "@/lib/kst";
import { particle } from "@/lib/particle";
import { type AccountPlan, type AccountPlanRow, resolveAccountPlan } from "@/lib/plan-period";
import { BETA_FREE, type PlanLimits, type PlanMeter, planLimits } from "@/lib/plans";
import type { RateLimitErrBody } from "@/lib/ratelimit";
import { logServerError } from "@/lib/server-log";
import { getAdminSupabase } from "@/lib/supabase/admin";

/**
 * Per-plan monthly limits (0068). A route claims units right before the AI call and gives them
 * back when nothing was made, so a failure never costs the student an allowance.
 *
 * During the free beta usage is only recorded: nobody is refused, and a database problem here
 * never blocks a request. Once billing opens the same calls enforce, and fail closed.
 */

const RPC_TIMEOUT_MS = 5000;

export interface QuotaItem {
  meter: PlanMeter;
  units?: number;
  /** The job this pays for: the database refunds it if the job ends in an error. */
  jobId?: string;
  /** Take what is left (maybe 0) instead of refusing the whole request. */
  partial?: boolean;
}

export type QuotaErrBody = RateLimitErrBody;

export interface QuotaClaim {
  /** Units this request may use. Equals the ask unless the item was partial. */
  granted(meter: PlanMeter): number;
  /** This meter was used for good (the file is saved): a later release leaves it counted. */
  keep(meter: PlanMeter): void;
  /** Nothing was made: give back everything that was not kept. */
  release(): Promise<void>;
  /** Fewer were made than claimed. */
  settle(meter: PlanMeter, units: number): Promise<void>;
}

export type QuotaResult =
  | { ok: true; claim: QuotaClaim }
  | { ok: false; status: number; body: QuotaErrBody; response: NextResponse<QuotaErrBody> };

export function planLimitsEnforced(): boolean {
  return !BETA_FREE;
}

export async function getAccountPlan(ownerId: string, now = new Date()): Promise<AccountPlan> {
  const { data, error } = await getAdminSupabase()
    .from("account_plans")
    .select("plan, own_ai, started_at, ends_at")
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (error) throw new Error("요금제를 확인하지 못했어요.", { cause: error });
  return resolveAccountPlan(data as AccountPlanRow | null, now);
}

const METER_COPY: Record<PlanMeter, { name: string; unit: string }> = {
  material: { name: "자료 올리기", unit: "개" },
  summary: { name: "AI 요약", unit: "개" },
  question: { name: "새 문제", unit: "개" },
  chat: { name: "AI 질문", unit: "회" },
  grade: { name: "서술형 AI 채점", unit: "문항" },
  helper: { name: "과제·발표 도우미", unit: "회" },
  exam_prep: { name: "시험 범위 총정리", unit: "회" },
  transcript: { name: "받아쓴 글 정리", unit: "개" },
};

export function limitMessage(input: {
  meter: PlanMeter;
  scope: "month" | "day";
  limit: number;
  used: number;
  asked: number;
  resetsAt: string;
}): string {
  const { name, unit } = METER_COPY[input.meter];
  if (input.limit === 0)
    return `${name}${particle(name, "은", "는")} 플러스 요금제부터 쓸 수 있어요.`;
  const left = Math.max(0, input.limit - input.used);
  if (input.scope === "day")
    return `오늘 ${name} ${input.limit}${unit}${particle(unit, "을", "를")} 다 썼어요. 내일 다시 쓸 수 있어요.`;
  const { month, day } = kstParts(input.resetsAt);
  const reset = `${month}월 ${day}일에 다시 채워져요.`;
  if (left > 0 && input.asked > left)
    return `이번 달 ${name} 한도가 ${left}${unit} 남았어요. ${left}${unit} 이하로 줄여 주세요. ${reset}`;
  return `이번 달 ${name} ${input.limit}${unit}${particle(unit, "을", "를")} 다 썼어요. ${reset}`;
}

function refuse(status: number, body: QuotaErrBody): Extract<QuotaResult, { ok: false }> {
  const headers: Record<string, string> = { "Cache-Control": "private, no-store" };
  if (body.retryAfterSec > 0) headers["Retry-After"] = String(body.retryAfterSec);
  return { ok: false, status, body, response: NextResponse.json(body, { status, headers }) };
}

function unavailable() {
  return refuse(503, {
    ok: false,
    kind: "plan-limit",
    error: "이번 달 사용 한도를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.",
    retryAfterSec: 30,
  });
}

function openClaim(items: readonly QuotaItem[]): QuotaClaim {
  return {
    granted: (meter) => items.find((item) => item.meter === meter)?.units ?? 1,
    keep: () => {},
    release: async () => {},
    settle: async () => {},
  };
}

/** What claim_plan_usage (0068) returns. */
interface ClaimRow {
  ok?: boolean;
  granted?: Partial<Record<PlanMeter, number>>;
  meter?: PlanMeter;
  scope?: "month" | "day";
  used?: number;
  limit?: number;
}

export async function claimPlanUsage(
  ownerId: string,
  items: readonly QuotaItem[],
  options: { now?: Date; enforced?: boolean } = {},
): Promise<QuotaResult> {
  const enforced = options.enforced ?? planLimitsEnforced();
  const now = options.now ?? new Date();
  if (items.length === 0) return { ok: true, claim: openClaim(items) };

  let account: AccountPlan;
  let limits: PlanLimits;
  try {
    // The beta never needs the plan: nothing is refused.
    account = enforced ? await getAccountPlan(ownerId, now) : resolveAccountPlan(null, now);
    limits = planLimits(account.plan, account.ownAi);
  } catch (error) {
    logServerError("[plan-quota] plan read failed", error);
    return unavailable();
  }

  const claimId = randomUUID();
  const settle = async (meter: PlanMeter | null, units: number) => {
    // Losing a refund must not turn the student's response into an error.
    try {
      const { error } = await getAdminSupabase().rpc("settle_plan_usage", {
        p_owner_id: ownerId,
        p_claim_id: claimId,
        p_meter: meter,
        p_units: Math.max(0, Math.floor(units)),
      });
      if (error) throw error;
    } catch (error) {
      logServerError("[plan-quota] settle failed", error);
    }
  };
  let result = null as ClaimRow | null;
  try {
    const { data, error } = await getAdminSupabase()
      .rpc("claim_plan_usage", {
        p_owner_id: ownerId,
        p_claim_id: claimId,
        p_items: items.map((item) => ({
          meter: item.meter,
          units: item.units ?? 1,
          monthLimit: limits.month[item.meter],
          ...(item.meter === "chat" && limits.chatPerDay !== null
            ? { dayLimit: limits.chatPerDay }
            : {}),
          ...(item.jobId ? { jobId: item.jobId } : {}),
          ...(item.partial ? { partial: true } : {}),
        })),
        p_enforced: enforced,
        p_period_start: account.startsAt,
        p_day_start: account.dayStartsAt,
      })
      .abortSignal(AbortSignal.timeout(RPC_TIMEOUT_MS));
    if (error) throw error;
    result = data as ClaimRow | null;
  } catch (error) {
    logServerError("[plan-quota] claim failed", error);
  }

  if (result?.ok === false && result.meter && METER_COPY[result.meter]) {
    const meter = result.meter;
    const scope = result.scope === "day" ? "day" : "month";
    const limit = result.limit ?? 0;
    const resetAt = scope === "day" ? account.dayResetsAt : account.resetsAt;
    return refuse(limit === 0 ? 403 : 429, {
      ok: false,
      kind: "plan-limit",
      error: limitMessage({
        meter,
        scope,
        limit,
        used: result.used ?? limit,
        asked: items.find((item) => item.meter === meter)?.units ?? 1,
        resetsAt: resetAt,
      }),
      retryAfterSec: limit === 0 ? 0 : secondsUntilReset(resetAt, now),
      ...(limit === 0 ? {} : { resetAt }),
    });
  }
  if (result?.ok !== true) {
    if (!enforced) return { ok: true, claim: openClaim(items) };
    // A claim that timed out may still have been written; the refused request must not pay.
    await settle(null, 0);
    return unavailable();
  }

  const granted = result.granted ?? {};
  const kept = new Set<PlanMeter>();
  return {
    ok: true,
    claim: {
      granted: (meter) => granted[meter] ?? 0,
      keep: (meter) => {
        kept.add(meter);
      },
      release: async () => {
        if (kept.size === 0) return settle(null, 0);
        for (const { meter } of items) if (!kept.has(meter)) await settle(meter, 0);
      },
      settle: (meter, units) => settle(meter, units),
    },
  };
}

/**
 * For routes that answer in the same request: claims, runs, and gives the units back when the
 * handler throws or answers with an error status.
 */
export async function withPlanUsage<T extends Response>(
  ownerId: string,
  items: readonly QuotaItem[],
  run: (claim: QuotaClaim) => Promise<T>,
): Promise<T | NextResponse<QuotaErrBody>> {
  const quota = await claimPlanUsage(ownerId, items);
  if (!quota.ok) return quota.response;
  let kept = false;
  try {
    const response = await run(quota.claim);
    kept = response.status < 400;
    return response;
  } finally {
    if (!kept) await quota.claim.release();
  }
}

/** Book-review drafts and draft checks are Max features on /plans. Null when allowed. */
export async function guardDraftHelper(
  ownerId: string,
): Promise<NextResponse<QuotaErrBody> | null> {
  if (!planLimitsEnforced()) return null;
  try {
    const { plan } = await getAccountPlan(ownerId);
    if (planLimits(plan).draftHelpers) return null;
  } catch (error) {
    logServerError("[plan-quota] plan read failed", error);
    return unavailable().response;
  }
  return refuse(403, {
    ok: false,
    kind: "plan-limit",
    error: "독후감과 초안 검토는 맥스 요금제에서 쓸 수 있어요.",
    retryAfterSec: 0,
  }).response;
}

export interface PlanUsageRow {
  meter: PlanMeter;
  label: string;
  used: number;
  limit: number;
  unit: string;
  /** Chat only: today's use against the daily cap. */
  day?: { used: number; limit: number };
}

export interface PlanUsageOverview {
  account: AccountPlan;
  rows: PlanUsageRow[];
}

/** This period's usage for the settings page. */
export async function getPlanUsage(ownerId: string, now = new Date()): Promise<PlanUsageOverview> {
  const account = await getAccountPlan(ownerId, now);
  const limits = planLimits(account.plan, account.ownAi);
  const { data, error } = await getAdminSupabase().rpc("plan_usage_totals", {
    p_owner_id: ownerId,
    p_period_start: account.startsAt,
    p_day_start: account.dayStartsAt,
  });
  if (error) throw new Error("이번 달 사용량을 불러오지 못했어요.", { cause: error });
  const used = new Map((data ?? []).map((row) => [row.meter, Number(row.month_units) || 0]));
  const today = new Map((data ?? []).map((row) => [row.meter, Number(row.day_units) || 0]));
  return {
    account,
    rows: (Object.keys(METER_COPY) as PlanMeter[])
      .filter((meter) => limits.month[meter] > 0)
      .map((meter) => ({
        meter,
        label: METER_COPY[meter].name,
        unit: METER_COPY[meter].unit,
        used: used.get(meter) ?? 0,
        limit: limits.month[meter],
        ...(meter === "chat" && limits.chatPerDay !== null
          ? { day: { used: today.get(meter) ?? 0, limit: limits.chatPerDay } }
          : {}),
      })),
  };
}

/** What a button that spends an allowance can say. Null while limits are off (the beta). */
export interface AllowanceLeft {
  meter: PlanMeter;
  unit: string;
  left: number;
  /** "day" when today's chat cap, not the month, is what runs out first. */
  scope: "month" | "day";
  resetsAt: string;
}

export function allowanceLeft(
  overview: PlanUsageOverview,
): Partial<Record<PlanMeter, AllowanceLeft>> {
  const out: Partial<Record<PlanMeter, AllowanceLeft>> = {};
  for (const row of overview.rows) {
    const month = Math.max(0, row.limit - row.used);
    const day = row.day ? Math.max(0, row.day.limit - row.day.used) : null;
    const byDay = day !== null && day < month;
    out[row.meter] = {
      meter: row.meter,
      unit: row.unit,
      left: byDay ? day : month,
      scope: byDay ? "day" : "month",
      resetsAt: byDay ? overview.account.dayResetsAt : overview.account.resetsAt,
    };
  }
  return out;
}

/** Read-only check before a file is sent, so a refused upload never reaches storage. */
export async function uploadAllowanceError(
  ownerId: string,
): Promise<{ status: number; error: string } | null> {
  if (!planLimitsEnforced()) return null;
  try {
    const { account, rows } = await getPlanUsage(ownerId);
    const row = rows.find((item) => item.meter === "material");
    if (!row || row.used < row.limit) return null;
    return {
      status: 429,
      error: limitMessage({
        meter: "material",
        scope: "month",
        limit: row.limit,
        used: row.used,
        asked: 1,
        resetsAt: account.resetsAt,
      }),
    };
  } catch (error) {
    logServerError("[plan-quota] upload check failed", error);
    const { status, body } = unavailable();
    return { status, error: body.error };
  }
}
