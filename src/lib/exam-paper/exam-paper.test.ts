import { describe, expect, it } from "vitest";
import { QuizQuestion } from "@/lib/schemas";
import { gradeFormat, splitEdges, splitTokens } from "./answer-grade";
import { expressionsEquivalent } from "./expression";
import { DISCRETE_MATH_R3 } from "./fixtures/discrete-math-r3";
import { itemFigure, PaperItem } from "./schema";
import { checkPaperAnswer, closedFormMatchesRecurrence, solveCompute } from "./solve";

describe("expression equivalence", () => {
  it.each([
    ["2*3^n + (-2)^n", "2·3ⁿ+(-2)^n"],
    ["2*3^n + (-2)^n", "(-2)^n+2(3^n)"],
    ["(2-n)3^n", "2*3^n - n*3^n"],
    ["3^(n-1)", "3^n/3"],
    ["(x+4)/3", "x/3 + 4/3"],
    ["(2x+1)^2-3", "4x^2+4x-2"],
    ["(1-n)(-3)^n", "a_n = (-3)^n - n(-3)^n"],
  ])("%s equals %s", (a, b) => {
    const variable = /x/u.test(a) ? "x" : "n";
    expect(expressionsEquivalent(a, b, variable)).toBe(true);
  });

  it.each([
    ["2*3^n + (-2)^n", "2*3^n + 2^n"],
    ["(2-n)3^n", "(2+n)3^n"],
    ["3^(n-1)", "3^n-1"],
    ["-2^n", "(-2)^n"],
    ["2x^2-5", "2x^2-5y"],
    ["2x^2-5", "alert(1)"],
  ])("%s differs from %s", (a, b) => {
    const variable = /x/u.test(a) ? "x" : "n";
    expect(expressionsEquivalent(a, b, variable)).toBe(false);
  });
});

describe("format graders", () => {
  it("accepts sequences with any separator", () => {
    expect(splitTokens("a-c-b-d")).toEqual(["a", "c", "b", "d"]);
    expect(splitTokens("a, c, b, d")).toEqual(["a", "c", "b", "d"]);
    expect(splitTokens("a → c → b → d")).toEqual(["a", "c", "b", "d"]);
    expect(splitTokens("acbd")).toEqual(["a", "c", "b", "d"]);
    expect(gradeFormat({ format: "sequence" }, "a-c-b-d", "A c B d").correct).toBe(true);
    expect(gradeFormat({ format: "sequence" }, "a-c-b-d", "a-b-c-d").correct).toBe(false);
  });

  it("treats undirected edges as unordered pairs", () => {
    expect(splitEdges("ab, ca, (b,d)", false)).toEqual(["ab", "ac", "bd"]);
    expect(splitEdges("a-b c-a", false)).toEqual(["ab", "ac"]);
    expect(gradeFormat({ format: "edges" }, "ab, ac, bd", "db ca ba").correct).toBe(true);
    expect(gradeFormat({ format: "edge-sequence" }, "ef, bd, ac", "fe, db, ca").correct).toBe(true);
    expect(gradeFormat({ format: "edge-sequence" }, "ef, bd, ac", "bd, ef, ac").correct).toBe(
      false,
    );
    expect(gradeFormat({ format: "edges" }, "ab", "abc").note).toBeTruthy();
  });

  it("reads numbers, infinity and repeated roots", () => {
    expect(gradeFormat({ format: "number" }, "-3", "−3").correct).toBe(true);
    expect(gradeFormat({ format: "number" }, "inf", "∞").correct).toBe(true);
    expect(gradeFormat({ format: "number" }, "0.5", "1/2").correct).toBe(true);
    expect(gradeFormat({ format: "number" }, "36", "약 36").note).toBeTruthy();
    expect(gradeFormat({ format: "number-set" }, "3, -2", "-2 3").correct).toBe(true);
    expect(gradeFormat({ format: "number-set" }, "-3", "-3, -3").correct).toBe(true);
    expect(gradeFormat({ format: "number-set" }, "3, -2", "3").correct).toBe(false);
  });

  it("grades O/X and selects", () => {
    expect(gradeFormat({ format: "ox" }, "O", "o").correct).toBe(true);
    expect(gradeFormat({ format: "ox" }, "X", "×").correct).toBe(true);
    expect(gradeFormat({ format: "ox" }, "X", "O").correct).toBe(false);
    expect(gradeFormat({ format: "select" }, "전사 함수만", "전사 함수만").correct).toBe(true);
    expect(gradeFormat({ format: "select" }, "전사 함수만", "전단사 함수").correct).toBe(false);
  });
});

describe("reference paper: 이산수학 기말 핵심 10문제 3회차", () => {
  it("is valid QuizQuestion data", () => {
    for (const question of DISCRETE_MATH_R3) {
      const parsed = QuizQuestion.safeParse(question);
      expect(parsed.success, `${question.id}: ${parsed.error?.message}`).toBe(true);
      expect(PaperItem.safeParse(question.paper).success).toBe(true);
    }
    const groups = new Map(DISCRETE_MATH_R3.map((q) => [q.paper!.group.no, q.paper!.group.points]));
    expect([...groups.values()].reduce((a, b) => a + b, 0)).toBe(100);
  });

  it("server-computed answers match every key in the paper", () => {
    let computed = 0;
    for (const question of DISCRETE_MATH_R3) {
      const check = checkPaperAnswer(question.paper!, question.answer);
      if (check.status === "computed") {
        computed++;
        expect(check.agreed, `${question.id} ${question.paper!.prompt}: ${check.answer}`).toBe(
          true,
        );
      }
      expect(check.status).not.toBe("failed");
    }
    expect(computed).toBeGreaterThanOrEqual(20);
  });

  it("recurrence keys reproduce their recurrences and reject near misses", () => {
    const nine = DISCRETE_MATH_R3.find((q) => q.paper?.recurrence && q.answer === "3^n+(-2)^n")!;
    expect(closedFormMatchesRecurrence(nine.paper!.recurrence!, "3^n + (-2)^n")).toBe(true);
    // The classic slip: fitting a1, a2 as if they were a0, a1.
    expect(closedFormMatchesRecurrence(nine.paper!.recurrence!, "(11/5)3^n - (6/5)(-2)^n")).toBe(
      false,
    );
  });

  it("grades a full correct answer sheet as correct", () => {
    for (const question of DISCRETE_MATH_R3) {
      const figure = itemFigure(question.paper!);
      const directed = figure?.kind === "graph" && figure.directed;
      expect(
        gradeFormat({ ...question.paper!, directed }, question.answer, question.answer).correct,
      ).toBe(true);
    }
  });

  it("dijkstra breaks ties lexicographically and keeps the first equal path", () => {
    const figure = {
      kind: "graph" as const,
      directed: false,
      nodes: ["a", "b", "c", "d"].map((id) => ({ id })),
      edges: [
        { from: "a", to: "b", weight: 1 },
        { from: "a", to: "c", weight: 1 },
        { from: "b", to: "d", weight: 1 },
        { from: "c", to: "d", weight: 1 },
      ],
    };
    expect(solveCompute(figure, { algo: "dijkstra-order", source: "a" })).toBe("a-b-c-d");
    expect(solveCompute(figure, { algo: "dijkstra-path", source: "a", target: "d" })).toBe("a-b-d");
  });
});
