import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  previous: vi.fn(),
  save: vi.fn(),
  cards: vi.fn(),
  loop: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({
  getOwnerId: async () => "owner",
  UnauthorizedError: class extends Error {},
}));
vi.mock("@/lib/data/attempts", () => ({
  getAttemptResults: mocks.previous,
  upsertAttemptResults: mocks.save,
}));
vi.mock("@/lib/data/reviews", () => ({ ensureReviewCards: mocks.cards }));
vi.mock("@/lib/data/wrong-loop", () => ({ applyWrongLoop: mocks.loop }));
vi.mock("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => ({
    from: () => {
      const query = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => ({
          data: {
            id: "quiz",
            mode: "generated",
            questions: [
              {
                id: 1,
                kind: "multiple-choice",
                difficulty: "보통",
                topic: "스케줄링",
                stem: "평균 대기 시간이 가장 짧은 비선점 스케줄링은 무엇인가?",
                choices: ["FCFS", "SJF", "RR", "MLQ"].map((text, i) => ({ key: "ABCD"[i], text })),
                answer: "B",
                explanation: "짧은 작업을 먼저 처리해 평균 대기 시간이 줄어든다.",
                evidence: "SJF는 평균 대기 시간이 가장 짧은 비선점 스케줄링이다.",
              },
            ],
          },
          error: null,
        }),
      };
      return query;
    },
  }),
}));

import { POST } from "./route";

const attemptId = "00000000-0000-4000-8000-000000000001";
const answer = async (body: Record<string, unknown>) => {
  const response = await POST(
    new Request("http://localhost/api/quiz/q/grade-one", {
      method: "POST",
      body: JSON.stringify({ answer: { questionId: 1, choice: "B" }, ...body }),
    }),
    { params: Promise.resolve({ id: "00000000-0000-4000-8000-000000000002" }) },
  );
  return { status: response.status, json: await response.json() };
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.save.mockResolvedValue({ attemptId, score: 0, total: 1, results: [] });
});

it("schedules the first answer and keeps its unsure mark", async () => {
  const { status, json } = await answer({ unsure: true });
  expect(status).toBe(200);
  expect(json.result).toMatchObject({ correct: true, unsure: true });
  expect(json.result.countedCorrect).toBeUndefined();
  expect(mocks.cards).toHaveBeenCalledTimes(1);
  expect(mocks.loop).toHaveBeenCalledTimes(1);
});

it("treats answering again as practice: the first verdict and mark still count", async () => {
  mocks.previous.mockResolvedValue([{ questionId: 1, correct: false, unsure: true }]);
  const { json } = await answer({ attemptId });
  expect(json.result).toMatchObject({ correct: true, countedCorrect: false, unsure: true });
  expect(mocks.cards).not.toHaveBeenCalled();
  expect(mocks.loop).not.toHaveBeenCalled();
});

it("counts the new answer when no one could judge the first", async () => {
  mocks.previous.mockResolvedValue([{ questionId: 1, correct: false, gradingSkipped: true }]);
  const { json } = await answer({ attemptId });
  expect(json.result.countedCorrect).toBeUndefined();
  expect(mocks.cards).toHaveBeenCalledTimes(1);
});
