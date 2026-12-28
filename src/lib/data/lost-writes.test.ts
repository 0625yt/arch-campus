import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemorySupabase } from "@/test/memory-supabase";

vi.mock("server-only", () => ({}));

let db = createMemorySupabase();
vi.mock("@/lib/supabase/admin", () => ({ getAdminSupabase: () => db.client }));
vi.mock("./quizzes", () => ({
  getQuizForSolving: async () => ({ questions: [{ id: 1 }, { id: 2 }] }),
  getExtractedExam: async () => null,
}));

const { upsertAttemptResults } = await import("./attempts");
const { rateReviewCard } = await import("./reviews");

const OWNER = "owner";
const QUIZ = "quiz";

function graded(questionId: number, correct: boolean) {
  return {
    questionId,
    correct,
    submitted: correct ? "B" : "A",
    answer: "B",
    explanation: "",
    evidence: "",
  } as unknown as Parameters<typeof upsertAttemptResults>[0]["newResults"][number];
}

describe("answers saved at the same time", () => {
  beforeEach(() => {
    db = createMemorySupabase({
      quiz_attempts: [
        { id: "attempt", owner_id: OWNER, quiz_id: QUIZ, results: [], score: 0, total: 0 },
      ],
    });
  });

  it("keeps both answers when two tabs save into one attempt at once", async () => {
    const [first, second] = await Promise.all([
      upsertAttemptResults({
        ownerId: OWNER,
        quizId: QUIZ,
        attemptId: "attempt",
        newResults: [graded(1, true)],
      }),
      upsertAttemptResults({
        ownerId: OWNER,
        quizId: QUIZ,
        attemptId: "attempt",
        newResults: [graded(2, false)],
      }),
    ]);
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    const [row] = db.rows("quiz_attempts");
    expect((row.results as Array<{ questionId: number }>).map((r) => r.questionId).sort()).toEqual([
      1, 2,
    ]);
    expect(row.total).toBe(2);
    expect(row.score).toBe(1);
    expect(row.revision).toBe(2);
  });

  it("keeps the first answer when it is answered again, but saves a verdict the student changed", async () => {
    const save = (correct: boolean, revise?: boolean) =>
      upsertAttemptResults({
        ownerId: OWNER,
        quizId: QUIZ,
        attemptId: "attempt",
        newResults: [graded(1, correct)],
        revise,
      });
    await save(false);
    expect((await save(true))?.score).toBe(0);
    expect((await save(true, true))?.score).toBe(1);
    expect(db.rows("quiz_attempts")[0].score).toBe(1);
  });
});

describe("review ratings", () => {
  beforeEach(() => {
    db = createMemorySupabase();
  });

  it("applies two ratings at once one after the other, each with its own log", async () => {
    await Promise.all([
      rateReviewCard({ ownerId: OWNER, quizId: QUIZ, questionId: 1, rating: 3 }),
      rateReviewCard({ ownerId: OWNER, quizId: QUIZ, questionId: 1, rating: 3 }),
    ]);
    const cards = db.rows("review_cards");
    expect(cards).toHaveLength(1);
    expect(cards[0].reps).toBe(2);
    expect(db.rows("review_logs")).toHaveLength(2);
  });
});
