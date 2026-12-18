import { describe, expect, it } from "vitest";
import { gradeQuiz } from "@/lib/services/grade-quiz";
import { MULTI_SUBJECT_SAMPLE } from "./exam-paper/fixtures/multi-subject-sample";
import { parseRichText, tokenizeCode } from "./rich-text";
import { QuizQuestion } from "./schemas";

describe("parseRichText", () => {
  it("lets a rejected dollar pair close into the next formula", () => {
    expect(parseRichText("Price $5; solve $x^2$.")).toEqual([
      { kind: "text", text: "Price $5; solve " },
      { kind: "math", tex: "x^2", display: false },
      { kind: "text", text: "." },
    ]);
  });

  it("reads a $ before a digit as a price, not a closing delimiter", () => {
    expect(parseRichText("$5, $10 (plan_A),$20")).toEqual([
      { kind: "text", text: "$5, $10 (plan_A),$20" },
    ]);
  });

  it("leaves plain text alone, currency included", () => {
    expect(parseRichText("가격은 $5와 $10이다.")).toEqual([
      { kind: "text", text: "가격은 $5와 $10이다." },
    ]);
  });

  it("reads inline and display math, chemistry and code", () => {
    expect(parseRichText("값은 \\(x^2\\)이고\n\\[\\frac{1}{2}\\]")).toEqual([
      { kind: "text", text: "값은 " },
      { kind: "math", tex: "x^2", display: false },
      { kind: "text", text: "이고\n" },
      { kind: "math", tex: "\\frac{1}{2}", display: true },
    ]);
    expect(parseRichText("\\ce{2H2 + O2 -> 2H2O} 반응")[0]).toEqual({
      kind: "math",
      tex: "\\ce{2H2 + O2 -> 2H2O}",
      display: false,
    });
    expect(parseRichText("`f(6)`의 값")[0]).toEqual({ kind: "code", code: "f(6)" });
    expect(parseRichText("$a_n = 2^n$")[0]).toMatchObject({ kind: "math", tex: "a_n = 2^n" });
  });

  it("splits fenced code blocks with their language", () => {
    const segments = parseRichText("다음 코드:\n```python\nprint(1)\n```\n결과는?");
    expect(segments).toEqual([
      { kind: "text", text: "다음 코드:\n" },
      { kind: "code-block", language: "python", code: "print(1)" },
      { kind: "text", text: "\n결과는?" },
    ]);
  });
});

describe("tokenizeCode", () => {
  it("marks comments, strings, numbers and keywords", () => {
    const kinds = (line: string, lang: string) =>
      tokenizeCode(line, lang)
        .filter((t) => t.kind !== "plain")
        .map((t) => `${t.kind}:${t.text}`);
    expect(kinds('return n  # base "case"', "python")).toEqual([
      "keyword:return",
      'comment:# base "case"',
    ]);
    expect(kinds("int x = 10; // ten", "c")).toEqual([
      "keyword:int",
      "number:10",
      "comment:// ten",
    ]);
    expect(kinds("SELECT name FROM t -- all", "sql")).toEqual([
      "keyword:SELECT",
      "keyword:FROM",
      "comment:-- all",
    ]);
  });
});

describe("multi-subject sample paper", () => {
  it("is valid and grades its own key as correct", () => {
    for (const question of MULTI_SUBJECT_SAMPLE) {
      const parsed = QuizQuestion.safeParse(question);
      expect(parsed.success, `${question.id}: ${parsed.error?.message}`).toBe(true);
    }
    const { results } = gradeQuiz(
      MULTI_SUBJECT_SAMPLE,
      MULTI_SUBJECT_SAMPLE.map((q) => ({ questionId: q.id, response: q.answer })),
    );
    expect(results.every((r) => r.correct)).toBe(true);
    expect(results.reduce((sum, r) => sum + (r.examPoints ?? 0), 0)).toBeCloseTo(100);
  });

  it("accepts scientific notation for large or small numbers", () => {
    const holes = MULTI_SUBJECT_SAMPLE.find((q) => q.answer === "2.25e4")!;
    for (const response of ["22500", "2.25×10^4", "2.25*10^4", "2.25e4"]) {
      const { results } = gradeQuiz([holes], [{ questionId: holes.id, response }]);
      expect(results[0].correct, response).toBe(true);
    }
  });
});
