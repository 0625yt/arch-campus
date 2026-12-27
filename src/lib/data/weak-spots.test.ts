import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { QuizQuestionT } from "@/lib/schemas";
import type { GradedResult } from "@/lib/services/grade-quiz";
import { aggregateWeakSpots } from "./weak-spots";

const question = (id: number, topic: string, stem: string, answer: string) =>
  ({
    id,
    kind: "short-answer",
    difficulty: "보통",
    topic,
    stem,
    choices: null,
    answer,
    explanation: "",
  }) as unknown as QuizQuestionT;

const result = (questionId: number, correct: boolean, submitted: string, gradedAt: string) =>
  ({
    questionId,
    kind: "short-answer",
    correct,
    answer: "",
    submitted,
    explanation: "",
    evidence: "",
    evidencePage: null,
    gradedAt,
  }) as GradedResult;

describe("aggregateWeakSpots", () => {
  const quizzes = new Map([
    [
      "q1",
      [
        question(1, "점화식", "a_n = 5a_{n-1} - 6a_{n-2}의 일반항", "-2^n + 2*3^n"),
        question(2, "다익스트라", "a에서 e까지 최단 거리", "10"),
        question(3, "오일러 회로", "오일러 회로가 있는가", "X"),
      ],
    ],
  ]);

  it("ranks topics by misses and keeps the wrong answer as the misconception", () => {
    const spots = aggregateWeakSpots(quizzes, [
      {
        quizId: "q1",
        createdAt: "2026-12-01T00:00:00Z",
        results: [
          result(1, false, "2^n + 3^n", "2026-12-01T00:00:00Z"),
          result(2, false, "12", "2026-12-01T00:00:00Z"),
          result(3, true, "X", "2026-12-01T00:00:00Z"),
        ],
      },
      {
        quizId: "q1",
        createdAt: "2026-12-05T00:00:00Z",
        results: [
          result(1, false, "3^n", "2026-12-05T00:00:00Z"),
          // Fixed since: its old miss counts at half weight.
          result(2, true, "10", "2026-12-05T00:00:00Z"),
        ],
      },
    ]);
    expect(spots.map((s) => s.topic)).toEqual(["점화식", "다익스트라"]);
    expect(spots[0]).toMatchObject({ misses: 2, answered: 2 });
    expect(spots[0].samples).toEqual([
      { question: "a_n = 5a_{n-1} - 6a_{n-2}의 일반항", answer: "-2^n + 2*3^n", submitted: "3^n" },
    ]);
    // A graduated question is still a weak spot, but shows no sample of a current mistake.
    expect(spots[1].samples).toEqual([]);
  });

  it("returns nothing when the student has not missed anything", () => {
    expect(
      aggregateWeakSpots(quizzes, [
        {
          quizId: "q1",
          createdAt: "2026-12-01T00:00:00Z",
          results: [result(3, true, "X", "2026-12-01T00:00:00Z")],
        },
      ]),
    ).toEqual([]);
  });
});
