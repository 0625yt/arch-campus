import { describe, expect, it } from "vitest";
import { summarizeQuizForm } from "./quiz-form-summary";

const base: Parameters<typeof summarizeQuizForm>[0] = {
  style: "classic",
  paperMode: "mix",
  difficulty: "보통",
  kinds: new Set(["short-answer", "multiple-choice"]),
  composition: null,
  compositionPending: false,
  scope: "",
  extraCount: 0,
  intentNote: " ",
};

describe("summarizeQuizForm", () => {
  it("lists the plain choices in UI order", () => {
    expect(summarizeQuizForm(base)).toBe("일반 문제, 보통, 객관식·단답형");
  });

  it("adds scope, bundle and request only when set", () => {
    expect(
      summarizeQuizForm({ ...base, scope: " 1~3장 ", extraCount: 1, intentNote: "비교" }),
    ).toBe("일반 문제, 보통, 객관식·단답형, 범위: 1~3장, 자료 2개 묶음, 추가 요청 있음");
  });

  it("tells the total and split of an exact composition", () => {
    const composition = {
      mode: "percent" as const,
      total: 20,
      values: { "multiple-choice": 50, "short-answer": 0, essay: 50 },
    };
    expect(summarizeQuizForm({ ...base, composition })).toBe(
      "일반 문제, 보통, 총 20문제, 객관식 10·서술형 10",
    );
    expect(summarizeQuizForm({ ...base, composition, compositionPending: true })).toBe(
      "일반 문제, 보통, 유형 구성 확인 필요",
    );
  });

  it("describes the paper style without classic kinds", () => {
    expect(summarizeQuizForm({ ...base, style: "paper", paperMode: "weak" })).toBe(
      "시험지 형식, 자주 틀린 개념, 보통",
    );
  });
});
