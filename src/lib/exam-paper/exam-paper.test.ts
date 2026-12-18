import { describe, expect, it } from "vitest";
import { QuizQuestion } from "@/lib/schemas";
import { gradeQuiz } from "@/lib/services/grade-quiz";
import { formatEdge, gradeFormat, splitEdges, splitTokens } from "./answer-grade";
import { expressionsEquivalent } from "./expression";
import { DISCRETE_MATH_R3 } from "./fixtures/discrete-math-r3";
import { itemFigure, PaperItem } from "./schema";
import {
  checkPaperAnswer,
  closedFormMatchesRecurrence,
  paperAnswerKey,
  solveCompute,
} from "./solve";

describe("expression equivalence", () => {
  it.each([
    ["2*3^n + (-2)^n", "2·3ⁿ+(-2)^n"],
    ["2*3^n + (-2)^n", "(-2)^n+2(3^n)"],
    ["(2-n)3^n", "2*3^n - n*3^n"],
    ["3^(n-1)", "3^n/3"],
    ["(x+4)/3", "x/3 + 4/3"],
    ["(2x+1)^2-3", "4x^2+4x-2"],
    ["(1-n)(-3)^n", "a_n = (-3)^n - n(-3)^n"],
    ["(x+4)/3", "f^(-1)(x) = (x+4)/3"],
    // Defined only for x >= 3: compared where both sides exist.
    ["sqrt(x-3)", "sqrt(x - 3)"],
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
    // Only positive sample points would hide these.
    ["x", "sqrt(x)*sqrt(x)"],
    ["x", "abs(x)"],
    // "=" is only allowed after a name such as a_n or f(x).
    ["x+1", "2x = x+1"],
    ["2", "2..3"],
    ["6", "2 3"],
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
    const shown = (raw: string, directed = false) => splitEdges(raw, directed)?.map(formatEdge);
    expect(shown("ab, ca, (b,d)")).toEqual(["ab", "ac", "bd"]);
    expect(shown("a-b c-a")).toEqual(["ab", "ac"]);
    expect(shown("ba", true)).toEqual(["ba"]);
    expect(gradeFormat({ format: "edges" }, "ab, ac, bd", "db ca ba").correct).toBe(true);
    expect(gradeFormat({ format: "edge-sequence" }, "ef, bd, ac", "fe, db, ca").correct).toBe(true);
    expect(gradeFormat({ format: "edge-sequence" }, "ef, bd, ac", "bd, ef, ac").correct).toBe(
      false,
    );
    expect(gradeFormat({ format: "edges" }, "ab", "abc").note).toBeTruthy();
  });

  it("keeps multi-letter node names apart", () => {
    // a-bc and ab-c used to share the key "abc".
    expect(gradeFormat({ format: "edges" }, "a-bc", "ab-c").correct).toBe(false);
    expect(gradeFormat({ format: "edges" }, "v1-v2, v2-v3", "v2-v1 v3-v2").correct).toBe(true);
    expect(gradeFormat({ format: "edges" }, "v1-v2", "v1v2").correct).toBe(false);
  });

  it("reads numbers, infinity and repeated roots", () => {
    expect(gradeFormat({ format: "number" }, "-3", "−3").correct).toBe(true);
    expect(gradeFormat({ format: "number" }, "inf", "∞").correct).toBe(true);
    expect(gradeFormat({ format: "number" }, "0.5", "1/2").correct).toBe(true);
    expect(gradeFormat({ format: "number" }, "36", "약 36").note).toBeTruthy();
    expect(gradeFormat({ format: "number-set" }, "3, -2", "-2 3").correct).toBe(true);
    expect(gradeFormat({ format: "number-set" }, "-3", "-3, -3").correct).toBe(true);
    expect(gradeFormat({ format: "number-set" }, "3, -2", "3").correct).toBe(false);
    expect(gradeFormat({ format: "number-set" }, "3, -2", "{3, -2}").correct).toBe(true);
    // Digits split by a space are two numbers, never 36.
    expect(gradeFormat({ format: "number" }, "36", "3 6").correct).toBe(false);
    expect(gradeFormat({ format: "number" }, "2", "2..3").correct).toBe(false);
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

  it("full answer sheet scores 100 points through gradeQuiz", () => {
    const { results } = gradeQuiz(
      DISCRETE_MATH_R3,
      DISCRETE_MATH_R3.map((q) => ({ questionId: q.id, response: q.answer })),
    );
    expect(results.every((r) => r.correct)).toBe(true);
    expect(results.reduce((sum, r) => sum + (r.examPoints ?? 0), 0)).toBe(100);
  });
});

const square = (weights: [number, number, number, number]) => ({
  kind: "graph" as const,
  directed: false,
  nodes: ["a", "b", "c", "d"].map((id) => ({ id })),
  edges: [
    { from: "a", to: "b", weight: weights[0] },
    { from: "a", to: "c", weight: weights[1] },
    { from: "b", to: "d", weight: weights[2] },
    { from: "c", to: "d", weight: weights[3] },
  ],
});

describe("graph solver ties", () => {
  it("refuses an order that depends on an unstated tie rule", () => {
    const figure = square([1, 1, 1, 1]);
    expect(solveCompute(figure, { algo: "dijkstra-order", source: "a" })).toBeNull();
    expect(
      solveCompute(figure, { algo: "dijkstra-order", source: "a", ties: "lexicographic" }),
    ).toBe("a-b-c-d");
    expect(solveCompute(figure, { algo: "kruskal-order" })).toBeNull();
    expect(solveCompute(figure, { algo: "dfs-order", source: "a" })).toBeNull();
    expect(solveCompute(figure, { algo: "dfs-order", source: "a", ties: "lexicographic" })).toBe(
      "a-b-d-c",
    );
  });

  it("refuses a shortest path when two paths are equally short", () => {
    const figure = square([1, 1, 1, 1]);
    expect(
      solveCompute(figure, {
        algo: "dijkstra-path",
        source: "a",
        target: "d",
        ties: "lexicographic",
      }),
    ).toBeNull();
    expect(solveCompute(figure, { algo: "dijkstra-distance", source: "a", target: "d" })).toBe("2");
    expect(
      solveCompute(square([1, 2, 1, 2]), { algo: "dijkstra-path", source: "a", target: "d" }),
    ).toBe("a-b-d");
  });

  it("treats float sums as ties", () => {
    const figure = square([0.1, 0.3, 0.2, 5]);
    // a-b-d = 0.1 + 0.2 ties with a-c = 0.3 under floating point.
    expect(solveCompute(figure, { algo: "dijkstra-order", source: "a" })).toBeNull();
  });

  it("sums MST weight from the picked edges, not a name lookup", () => {
    const figure = {
      kind: "graph" as const,
      directed: false,
      nodes: ["a", "ab", "b", "c"].map((id) => ({ id })),
      edges: [
        { from: "a", to: "b", weight: 1 },
        { from: "ab", to: "c", weight: 2 },
        { from: "a", to: "c", weight: 4 },
      ],
    };
    expect(solveCompute(figure, { algo: "mst-weight" })).toBe("7");
  });

  it("an isolated vertex breaks Euler paths and circuits", () => {
    const figure = {
      kind: "graph" as const,
      directed: false,
      nodes: ["a", "b", "c", "d"].map((id) => ({ id })),
      edges: [
        { from: "a", to: "b" },
        { from: "b", to: "c" },
        { from: "c", to: "a" },
      ],
    };
    expect(solveCompute(figure, { algo: "euler-circuit" })).toBe("X");
    expect(solveCompute(figure, { algo: "euler-path" })).toBe("X");
  });
});

describe("answer keys at grading time", () => {
  const prim = DISCRETE_MATH_R3.find((q) => q.paper?.compute?.algo === "dijkstra-order")!;

  it("grades against the computed key when the stored answer is wrong", () => {
    const corrupted = { ...prim, answer: "a-b-c-d-e-f" };
    expect(paperAnswerKey(corrupted.paper!, corrupted.answer)).toBe(prim.answer);
    const { results } = gradeQuiz([corrupted], [{ questionId: prim.id, response: prim.answer }]);
    expect(results[0].correct).toBe(true);
    expect(results[0].answer).toBe(prim.answer);
  });

  it("shows the key for a blank answer", () => {
    const { results } = gradeQuiz([prim], [{ questionId: prim.id, response: "  " }]);
    expect(results[0]).toMatchObject({ correct: false, answer: prim.answer, submitted: null });
  });
});

describe("QuizQuestion paper rules", () => {
  const base = DISCRETE_MATH_R3.find((q) => q.paper?.format === "ox")!;

  it("rejects a paper item dressed as multiple choice", () => {
    const parsed = QuizQuestion.safeParse({
      ...base,
      kind: "multiple-choice",
      answer: "A",
      choices: ["A", "B", "C", "D"].map((key) => ({ key, text: `보기 ${key}` })),
    });
    expect(parsed.success).toBe(false);
  });

  it("rejects a rubric on an exactly graded blank", () => {
    const parsed = QuizQuestion.safeParse({
      ...base,
      exam: { points: 2, rubric: [{ point: "O/X", score: 2 }] },
    });
    expect(parsed.success).toBe(false);
  });
});
