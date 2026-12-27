import { describe, expect, it } from "vitest";
import {
  formatWon,
  ownAiDiscount,
  PLAN_LIMITS,
  PLANS,
  planLimits,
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

  it("enforces the numbers the page shows", () => {
    for (const plan of PLANS) {
      const text = [...plan.features, ...plan.archAi].join(" ");
      const { month, chatPerDay, lectureMinutes } = PLAN_LIMITS[plan.id];
      expect(text).toContain(`월 자료 ${month.material}개`);
      expect(text).toContain(`새 문제 월 ${month.question}개`);
      expect(text).toContain(`질문 월 ${month.chat}회`);
      expect(text).toMatch(new RegExp(`AI 채점[은]? 월 ${month.grade}문항`));
      expect(text).toMatch(new RegExp(`정리 월 ${month.transcript}개`));
      if (plan.id === "free") continue;
      expect(text).toContain(`요약 월 ${month.summary}개`);
      expect(text).toContain(`도우미 월 ${month.helper}회`);
      expect(text).toContain(`총정리 월 ${month.exam_prep}회`);
      expect(text).toContain(`하루 ${chatPerDay}회`);
      expect(text).toContain(`받아쓰기 월 ${lectureMinutes / 60}시간`);

      const own = planLimits(plan.id, true);
      const ownText = plan.ownAi.join(" ");
      expect(ownText).toContain(`요약 ${own.month.summary}개`);
      expect(ownText).toContain(`새 문제 ${own.month.question}개`);
      expect(ownText).toContain(`질문 월 ${own.month.chat}회 (하루 ${own.chatPerDay}회)`);
      expect(ownText).toContain(`채점 ${own.month.grade}문항`);
      expect(ownText).toContain(`도우미 월 ${own.month.helper}회`);
      expect(ownText).toContain(`총정리 월 ${own.month.exam_prep}회`);
      expect(own.month.material).toBe(month.material);
      expect(own.month.transcript).toBe(month.transcript);
    }
  });

  it("gives the free plan no price", () => {
    const free = PLANS.find((p) => p.id === "free");
    expect(free?.month).toBe(0);
    expect(free && semesterSaving(free)).toBe(0);
  });
});
