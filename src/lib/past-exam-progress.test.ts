import { expect, it } from "vitest";
import { pastExamCategory, pastExamProgress } from "./past-exam-progress";
import type { ExamExtractedQuestionT } from "./schemas";

const q: ExamExtractedQuestionT = {
  id: 1,
  kind: "multiple-choice",
  stem: "다음에서 옳은 답을 모두 고르시오.",
  choices: [
    { key: "A", text: "첫째" },
    { key: "E", text: "다섯째" },
  ],
  answer: "A, E",
  explanation: null,
  sourcePageNum: 1,
  sourceQuote: "원문",
  needsManualCheck: false,
  answerSource: "material",
};
const result = (correct: boolean, time: string) => ({
  questionId: 1,
  kind: "multiple-choice",
  correct,
  submitted: correct ? "A, E" : "A",
  answer: "A, E",
  explanation: "원문",
  gradedAt: time,
});
it("counts repeated errors per item and type, while a later correct response resolves the current error", () => {
  const rows = [
    {
      id: "a",
      created_at: "2026-10-20T00:00:00Z",
      results: [result(false, "2026-10-20T00:00:00Z")],
    },
    {
      id: "b",
      created_at: "2026-10-20T00:01:00Z",
      results: [result(false, "2026-10-20T00:01:00Z")],
    },
    {
      id: "c",
      created_at: "2026-10-20T00:02:00Z",
      results: [result(true, "2026-10-20T00:02:00Z")],
    },
  ];
  const r = pastExamProgress([q], rows);
  expect(r.items[0]).toMatchObject({ attempts: 3, wrong: 2, latestCorrect: true });
  expect(r.unresolved).toEqual([]);
  expect(r.frequent).toEqual([1]);
  expect(r.types[0]).toMatchObject({
    category: "객관식 · 복수 정답",
    attempts: 3,
    wrong: 2,
    unresolved: 0,
  });
  expect(pastExamProgress([q], [rows[0], rows[1]]).unresolved).toEqual([1]);
});
it("does not count duplicate delivery, unattempted questions or an unknown question", () => {
  const row = {
    id: "a",
    created_at: "2026-10-20T00:00:00Z",
    results: [
      result(false, "2026-10-20T00:00:00Z"),
      { ...result(false, "2026-10-20T00:00:00Z"), questionId: 99 },
    ],
  };
  expect(pastExamProgress([q], [row, row]).items[0].wrong).toBe(1);
  expect(
    pastExamProgress(
      [q],
      [{ ...row, results: [{ ...result(false, "2026-10-20T00:00:00Z"), submitted: "" }] }],
    ).items,
  ).toEqual([]);
});
it("retains O/X, short, matching and essay categories without an AI classification call", () => {
  expect(pastExamCategory({ ...q, kind: "short-answer", answer: "X (거짓)" })).toBe("O/X");
  expect(pastExamCategory({ ...q, kind: "essay" })).toBe("서술형");
  expect(
    pastExamCategory({ ...q, kind: "short-answer", stem: "다음 빈칸을 채우시오.", answer: "단어" }),
  ).toBe("단답·빈칸형");
  expect(
    pastExamCategory({ ...q, kind: "short-answer", stem: "짝을 연결하시오.", answer: "가" }),
  ).toBe("연결·기호형");
});

it("chooses the same latest judgement for timestamp ties regardless of input ordering", () => {
  const a = {
      id: "a",
      created_at: "2026-10-20T00:00:00Z",
      results: [result(false, "2026-10-20T00:00:00Z")],
    },
    b = { ...a, id: "b", results: [result(true, "2026-10-20T00:00:00Z")] };
  expect(pastExamProgress([q], [a, b])).toEqual(pastExamProgress([q], [b, a]));
});
