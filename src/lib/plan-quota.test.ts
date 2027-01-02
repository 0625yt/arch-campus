import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), plan: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => ({
    rpc: (name: string, args: unknown) => {
      const result = Promise.resolve(mocks.rpc(name, args));
      return Object.assign(result, { abortSignal: () => result });
    },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.plan }) }) }),
  }),
}));

import {
  allowanceLeft,
  claimPlanUsage,
  getPlanUsage,
  limitMessage,
  withPlanUsage,
} from "./plan-quota";

const now = new Date("2026-12-25T03:00:00Z");
const enforced = { now, enforced: true };

describe("claimPlanUsage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.plan.mockResolvedValue({ data: null, error: null });
    mocks.rpc.mockReturnValue({ data: { ok: true, granted: { chat: 1 } }, error: null });
  });

  it("sends the account's own limits", async () => {
    mocks.plan.mockResolvedValue({
      data: { plan: "plus", own_ai: true, started_at: "2026-12-20T00:00:00Z", ends_at: null },
      error: null,
    });
    await claimPlanUsage("u", [{ meter: "chat" }], enforced);
    expect(mocks.rpc).toHaveBeenCalledWith(
      "claim_plan_usage",
      expect.objectContaining({
        p_enforced: true,
        p_period_start: "2026-12-20T00:00:00.000Z",
        p_items: [{ meter: "chat", units: 1, monthLimit: 125, dayLimit: 20 }],
      }),
    );
  });

  it("refuses with a Korean reason and the reset day", async () => {
    mocks.rpc.mockReturnValue({
      data: { ok: false, meter: "question", scope: "month", used: 10, limit: 10 },
      error: null,
    });
    const result = await claimPlanUsage("u", [{ meter: "question", units: 5 }], enforced);
    expect(result).toMatchObject({
      ok: false,
      status: 429,
      body: {
        kind: "plan-limit",
        error: "이번 달 새 문제 10개를 다 썼어요. 1월 1일에 다시 채워져요.",
      },
    });
  });

  it("answers 403 for a feature the plan does not have", async () => {
    mocks.rpc.mockReturnValue({
      data: { ok: false, meter: "helper", scope: "month", used: 0, limit: 0 },
      error: null,
    });
    expect(await claimPlanUsage("u", [{ meter: "helper" }], enforced)).toMatchObject({
      status: 403,
      body: { error: "과제·발표 도우미는 플러스 요금제부터 쓸 수 있어요." },
    });
  });

  it("fails closed when enforced, and takes back a claim that may have been written", async () => {
    mocks.rpc.mockReturnValue({ data: null, error: { message: "timeout" } });
    expect(await claimPlanUsage("u", [{ meter: "chat" }], enforced)).toMatchObject({ status: 503 });
    expect(mocks.rpc).toHaveBeenLastCalledWith("settle_plan_usage", expect.anything());
    mocks.plan.mockResolvedValue({ data: null, error: { message: "down" } });
    expect(await claimPlanUsage("u", [{ meter: "chat" }], enforced)).toMatchObject({ status: 503 });
  });

  it("never blocks the free beta, even when the database call fails", async () => {
    mocks.rpc.mockReturnValue({ data: null, error: { message: "no function" } });
    const result = await claimPlanUsage("u", [{ meter: "question", units: 7 }], {
      now,
      enforced: false,
    });
    expect(result.ok && result.claim.granted("question")).toBe(7);
    expect(mocks.plan).not.toHaveBeenCalled();
  });
});

describe("withPlanUsage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.rpc.mockReturnValue({ data: { ok: true, granted: { chat: 1 } }, error: null });
  });
  const settled = () => mocks.rpc.mock.calls.filter(([name]) => name === "settle_plan_usage");

  it("keeps the claim on success and gives it back on an error answer or a throw", async () => {
    await withPlanUsage("u", [{ meter: "chat" }], async () => new Response("ok"));
    expect(settled()).toHaveLength(0);
    await withPlanUsage("u", [{ meter: "chat" }], async () => new Response("", { status: 502 }));
    expect(settled()).toHaveLength(1);
    await expect(
      withPlanUsage("u", [{ meter: "chat" }], async () => {
        throw new Error("down");
      }),
    ).rejects.toThrow("down");
    expect(settled()).toHaveLength(2);
  });
});

it("still counts a kept meter when the rest is given back", async () => {
  vi.clearAllMocks();
  mocks.rpc.mockReturnValue({ data: { ok: true, granted: {} }, error: null });
  await withPlanUsage("u", [{ meter: "material" }, { meter: "question" }], async (claim) => {
    claim.keep("material");
    return new Response("", { status: 422 });
  });
  expect(
    mocks.rpc.mock.calls.filter(([name]) => name === "settle_plan_usage").map(([, a]) => a.p_meter),
  ).toEqual(["question"]);
});

describe("limitMessage", () => {
  const base = { limit: 300, used: 296, resetsAt: "2027-01-20T00:00:00Z" };
  it("says how many are left when the request asked for more", () => {
    expect(limitMessage({ ...base, meter: "question", scope: "month", asked: 10 })).toBe(
      "이번 달 새 문제 한도가 4개 남았어요. 4개 이하로 줄여 주세요. 1월 20일에 다시 채워져요.",
    );
  });
  it("points to tomorrow for the daily cap", () => {
    expect(
      limitMessage({ ...base, meter: "chat", scope: "day", limit: 40, used: 40, asked: 1 }),
    ).toBe("오늘 AI 질문 40회를 다 썼어요. 내일 다시 쓸 수 있어요.");
  });
});

describe("allowance hints", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.plan.mockResolvedValue({
      data: { plan: "plus", own_ai: false, started_at: "2026-12-20T00:00:00Z", ends_at: null },
      error: null,
    });
  });

  it("counts today's chat cap when it runs out before the month", async () => {
    mocks.rpc.mockReturnValue({
      data: [
        { meter: "chat", month_units: 100, day_units: 38 },
        { meter: "question", month_units: 280, day_units: 0 },
      ],
      error: null,
    });
    const left = allowanceLeft(await getPlanUsage("u", now));
    expect(left.chat).toMatchObject({ left: 2, scope: "day" });
    expect(left.question).toMatchObject({ left: 20, scope: "month", unit: "개" });
    // Helpers the plan has (5) but were never used still show their full allowance.
    expect(left.helper).toMatchObject({ left: 5 });
  });

  it("never goes below zero", async () => {
    mocks.rpc.mockReturnValue({
      data: [{ meter: "summary", month_units: 60, day_units: 0 }],
      error: null,
    });
    expect(allowanceLeft(await getPlanUsage("u", now)).summary?.left).toBe(0);
  });
});
