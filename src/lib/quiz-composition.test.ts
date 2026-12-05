import { describe, expect, it } from "vitest";
import { CourseExamProfile, emptyExamProfile } from "./course-exam";
import {
  addQuotaSpares,
  emptyKindCounts,
  parseQuizComposition,
  QuizComposition,
  resolveQuizComposition,
  splitKindCounts,
} from "./quiz-composition";

describe("user-defined quiz defaults", () => {
  it("imports ten multiple-choice and ten essays as twenty questions", () => {
    const result = parseQuizComposition("객관식 10문제 서술 10문제");
    expect(result.error).toBeNull();
    expect(resolveQuizComposition(result.value!)).toEqual({
      ok: true,
      total: 20,
      counts: { "multiple-choice": 10, "short-answer": 0, essay: 10 },
      kinds: ["multiple-choice", "essay"],
    });
  });
  it("imports a 50/50 distribution against an explicit or currently selected total", () => {
    for (const [text, total] of [
      ["총 20문제, 객관식 50%, 서술형 50%", null],
      ["객관식 50% / 서술 50%", 20],
    ] as const) {
      const r = parseQuizComposition(text, total);
      expect(r.error).toBeNull();
      expect(resolveQuizComposition(r.value!)).toMatchObject({
        ok: true,
        total: 20,
        counts: { "multiple-choice": 10, essay: 10 },
      });
    }
  });
  it("does not invent an unspecified remaining percentage or total", () => {
    const partial = parseQuizComposition("객관식 50%", 20);
    expect(partial.error).toContain("현재 50%");
    expect(partial.value?.values.essay).toBe(0);
    expect(parseQuizComposition("객관식 50% 서술형 50%").error).toContain("총문제 수");
  });
  it.each([
    ["총 30문제 객관식 10문제 서술 10문제", "합계"],
    ["객관식 80% 서술 30%", "110%"],
    ["객관식 50% 서술 10문제", "섞지"],
    ["서술 10문제 논술형 10문제", "중복"],
    ["객관식 10문제 서술 10문제 반드시 영어로", "추가 요청"],
    ["총 20문제 총 30문제 객관식 20문제", "서로 다른"],
    ["객관식 51문제", "1~50"],
  ])("rejects ambiguous or invalid configuration: %s", (text, message) => {
    expect(parseQuizComposition(text).error).toContain(message);
  });
  it("rounds indivisible totals deterministically and prevents a requested type disappearing", () => {
    const ratio = {
      mode: "percent" as const,
      total: 7,
      values: { ...emptyKindCounts(), "multiple-choice": 50, essay: 50 },
    };
    expect(resolveQuizComposition(ratio)).toMatchObject({
      ok: true,
      counts: { "multiple-choice": 4, essay: 3 },
    });
    expect(resolveQuizComposition({ ...ratio, total: 1 })).toMatchObject({
      ok: false,
      error: expect.stringContaining("0문항"),
    });
  });
  it("preserves quotas across uneven parallel batches and only adds spares of selected types", () => {
    const target = { "multiple-choice": 37, "short-answer": 8, essay: 5 };
    const rows = splitKindCounts(target, [13, 13, 12, 12]);
    expect(rows.map((r) => Object.values(r).reduce((a, b) => a + b, 0))).toEqual([13, 13, 12, 12]);
    expect(
      rows.reduce(
        (a, r) => ({
          "multiple-choice": a["multiple-choice"] + r["multiple-choice"],
          "short-answer": a["short-answer"] + r["short-answer"],
          essay: a.essay + r.essay,
        }),
        emptyKindCounts(),
      ),
    ).toEqual(target);
    expect(addQuotaSpares({ "multiple-choice": 10, "short-answer": 0, essay: 10 }, 2)).toEqual({
      "multiple-choice": 11,
      "short-answer": 0,
      essay: 11,
    });
  });
  it("keeps older saved profiles compatible and validates new preferences at the profile boundary", () => {
    const old = { ...emptyExamProfile() };
    delete (old as Partial<typeof old>).questionComposition;
    expect(CourseExamProfile.parse(old).questionComposition).toBeNull();
    const invalid = {
      mode: "percent",
      total: 20,
      values: { ...emptyKindCounts(), "multiple-choice": 50 },
    };
    expect(CourseExamProfile.safeParse({ ...old, questionComposition: invalid }).success).toBe(
      false,
    );
    expect(
      QuizComposition.parse({
        mode: "counts",
        total: 5,
        values: { "multiple-choice": 10, "short-answer": 0, essay: 10 },
      }).total,
    ).toBe(20);
  });
});
