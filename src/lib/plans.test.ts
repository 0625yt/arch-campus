import { describe, expect, it } from "vitest";
import { formatWon, PLANS, SEMESTER_MONTHS, semesterSaving } from "./plans";

describe("plans", () => {
  it("formats won with thousands separators", () => {
    expect(formatWon(4900)).toBe("4,900원");
    expect(formatWon(0)).toBe("0원");
  });

  it("makes every paid semester price cheaper than paying monthly", () => {
    for (const plan of PLANS.filter((p) => p.month > 0)) {
      expect(plan.semester).toBeLessThan(plan.month * SEMESTER_MONTHS);
      expect(semesterSaving(plan)).toBeGreaterThan(0);
    }
  });

  it("keeps own-AI cheaper than our-AI plus", () => {
    const byo = PLANS.find((p) => p.id === "byo");
    const plus = PLANS.find((p) => p.id === "plus");
    expect(byo && plus && byo.month < plus.month).toBe(true);
  });

  it("gives the free plan no price", () => {
    const free = PLANS.find((p) => p.id === "free");
    expect(free?.month).toBe(0);
    expect(free && semesterSaving(free)).toBe(0);
  });
});
