import { expect, it, vi } from "vitest";
import type { QuizQuestionT } from "@/lib/schemas";
import { gradeQuiz } from "@/lib/services/grade-quiz";
import { getAttemptSummary } from "./attempts";
import { getQuizForSolving } from "./quizzes";

const rows = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => ({
    from: (table: string) => {
      const query = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => ({ data: rows.get(table), error: null }),
      };
      return query;
    },
  }),
}));

it("keeps the same graph through solving, grading, saved results and wrong-answer practice", async () => {
  const graph: QuizQuestionT = {
    id: 1,
    kind: "short-answer",
    difficulty: "보통",
    topic: "최단 경로",
    stem: "제시된 그래프에서 A와 C 사이의 최단 거리를 숫자로 쓰세요.",
    passage: "[가상 방향 그래프]\nA → B (2)\nB → C (4)\nA → C (9)",
    visual: "network",
    answer: "6",
    explanation: "A에서 B를 거쳐 C로 가는 총 가중치는 6으로 직접 연결보다 작아요.",
    evidence: "최단 경로는 사용한 간선의 가중치 합이 가장 작은 경로이다.",
  };
  const legacy: QuizQuestionT = { ...graph, id: 2, passage: undefined, visual: undefined };
  const questions = JSON.parse(JSON.stringify([graph, legacy]));
  rows.set("quizzes", {
    id: "quiz",
    title: "연습 문제",
    difficulty: "보통",
    watermark: "자료 기반 학습용 문제입니다.",
    questions,
  });

  const solve = await getQuizForSolving({ ownerId: "owner", quizId: "quiz" });
  expect(solve?.questions).toHaveLength(2);
  expect(solve?.questions[0]).toMatchObject({ visual: "network", passage: graph.passage });
  expect(solve?.questions[0]).not.toHaveProperty("answer");
  expect(solve?.questions[0]).not.toHaveProperty("answerGuide");
  expect(solve?.questions[0]).not.toHaveProperty("evidence");
  expect(solve?.questions[1].visual).toBeUndefined();

  const graded = gradeQuiz([graph], [{ questionId: 1, response: "9" }]);
  expect(graded.results[0]).toMatchObject({ correct: false, answer: "6" });
  rows.set("attempt_summary_v", {
    attempt_id: "attempt",
    quiz_id: "quiz",
    attempted_at: "2026-11-26T01:00:00Z",
    score: 0,
    total: 1,
    questions,
    results: graded.results,
  });
  const review = await getAttemptSummary({ ownerId: "owner", attemptId: "attempt" });
  expect(review?.questions).toMatchObject([
    { id: 1, visual: "network", passage: graph.passage, answer: "6", correct: false },
  ]);
  const retry = await getQuizForSolving({ ownerId: "owner", quizId: "quiz", onlyQuestionIds: [1] });
  expect(retry?.questions).toEqual(solve?.questions.slice(0, 1));
  expect(gradeQuiz([graph], [{ questionId: 1, response: "6" }]).score).toBe(1);
});
