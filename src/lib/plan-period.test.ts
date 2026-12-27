import { describe, expect, it } from "vitest";
import { resolveAccountPlan } from "./plan-period";

const row = (started_at: string, ends_at: string | null = null) => ({
  plan: "plus" as const,
  own_ai: false,
  started_at,
  ends_at,
});

describe("resolveAccountPlan", () => {
  it("uses the KST calendar month for free accounts", () => {
    const plan = resolveAccountPlan(null, new Date("2026-12-31T15:30:00Z"));
    expect(plan).toMatchObject({
      plan: "free",
      startsAt: "2026-12-31T15:00:00.000Z",
      resetsAt: "2027-01-31T15:00:00.000Z",
      dayStartsAt: "2026-12-31T15:00:00.000Z",
    });
  });

  it("renews a paid allowance on the billing day, not on the 1st", () => {
    const paid = row("2026-12-20T03:00:00Z", "2027-04-20T03:00:00Z");
    expect(resolveAccountPlan(paid, new Date("2027-01-20T02:59:59Z"))).toMatchObject({
      plan: "plus",
      startsAt: "2026-12-20T03:00:00.000Z",
      resetsAt: "2027-01-20T03:00:00.000Z",
    });
    expect(resolveAccountPlan(paid, new Date("2027-01-20T03:00:00Z")).startsAt).toBe(
      "2027-01-20T03:00:00.000Z",
    );
  });

  it("falls back to the last day of a shorter month and returns to the 31st", () => {
    const paid = row("2027-01-31T03:00:00Z");
    expect(resolveAccountPlan(paid, new Date("2027-02-10T00:00:00Z")).resetsAt).toBe(
      "2027-02-28T03:00:00.000Z",
    );
    expect(resolveAccountPlan(paid, new Date("2027-03-01T00:00:00Z"))).toMatchObject({
      startsAt: "2027-02-28T03:00:00.000Z",
      resetsAt: "2027-03-31T03:00:00.000Z",
    });
  });

  it("is free again once the plan ended, counting from that moment", () => {
    const paid = row("2026-11-10T03:00:00Z", "2026-12-10T03:00:00Z");
    expect(resolveAccountPlan(paid, new Date("2026-12-15T00:00:00Z"))).toMatchObject({
      plan: "free",
      startsAt: "2026-12-10T03:00:00.000Z",
    });
    expect(resolveAccountPlan(paid, new Date("2027-01-15T00:00:00Z")).startsAt).toBe(
      "2026-12-31T15:00:00.000Z",
    );
  });

  it("does not start a plan early", () => {
    expect(
      resolveAccountPlan(row("2027-01-01T00:00:00Z"), new Date("2026-12-25T00:00:00Z")).plan,
    ).toBe("free");
  });
});
