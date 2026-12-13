import { describe, expect, it } from "vitest";
import {
  formatWon,
  ownAiDiscount,
  PLANS,
  planPrice,
  SEMESTER_MONTHS,
  semesterSaving,
} from "./plans";

describe("plans", () => {
  it("formats won with thousands separators", () => {
    expect(formatWon(4900)).toBe("4,900원");
    expect(formatWon(0)).toBe("0원");
  });

  it("makes every paid semester price cheaper than paying monthly", () => {
    for (const plan of PLANS.filter((p) => p.semester > 0)) {
      for (const own of [false, true]) {
        const price = planPrice(plan, own);
        expect(price.semester).toBeLessThan(price.month * SEMESTER_MONTHS);
        expect(semesterSaving(plan, own)).toBeGreaterThan(0);
      }
    }
  });

  it("makes every paid plan cheaper with the student's own AI, same features", () => {
    for (const plan of PLANS.filter((p) => p.month > 0)) {
      expect(ownAiDiscount(plan)).toBeGreaterThan(0);
      if (plan.semester > 0) expect(plan.byoSemester).toBeLessThan(plan.semester);
      expect(plan.ownAi.length).toBeGreaterThan(0);
    }
  });

  it("orders plans free, plus, max with rising prices", () => {
    expect(PLANS.map((p) => p.id)).toEqual(["free", "plus", "max"]);
    expect(PLANS[1]!.month).toBeLessThan(PLANS[2]!.month);
    expect(PLANS[1]!.byoMonth).toBeLessThan(PLANS[2]!.byoMonth);
  });

  it("gives the free plan no price", () => {
    const free = PLANS.find((p) => p.id === "free");
    expect(free?.month).toBe(0);
    expect(free && semesterSaving(free)).toBe(0);
  });
});
