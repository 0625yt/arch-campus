import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemorySupabase } from "@/test/memory-supabase";

let db = createMemorySupabase();
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ getAdminSupabase: () => db.client }));

const { ensureReviewCards, rateUnratedDueCards } = await import("./reviews");

const OWNER = "user-1";
const QUIZ = "00000000-0000-4000-8000-000000000001";
const cardOf = (questionId: number) =>
  db.rows("review_cards").find((row) => row.question_id === questionId);

describe("when a question comes back", () => {
  beforeEach(() => {
    db = createMemorySupabase();
    // 21:00 in Korea on 12/23.
    vi.useFakeTimers({ now: new Date("2026-12-23T12:00:00.000Z") });
  });
  afterEach(() => vi.useRealTimers());

  it("brings a missed question back tomorrow and spreads right ones over 3 to 7 days", async () => {
    const results = Array.from({ length: 11 }, (_, i) => ({ questionId: i, correct: i !== 0 }));
    await ensureReviewCards({ ownerId: OWNER, quizId: QUIZ, results });
    expect(cardOf(0)?.due_at).toBe("2026-12-23T15:00:00.000Z");
    const days = results
      .slice(1)
      .map(({ questionId }) => String(cardOf(questionId)?.due_at).slice(0, 10));
    expect(new Set(days)).toEqual(
      new Set(["2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29"]),
    );
  });

  it("brings a right but unsure answer back tomorrow", async () => {
    await ensureReviewCards({
      ownerId: OWNER,
      quizId: QUIZ,
      results: [{ questionId: 4, correct: true, unsure: true }],
    });
    expect(cardOf(4)?.due_at).toBe("2026-12-23T15:00:00.000Z");
  });

  it("moves a due card once when the same answer arrives twice, to the start of a later day", async () => {
    await ensureReviewCards({
      ownerId: OWNER,
      quizId: QUIZ,
      results: [{ questionId: 1, correct: false }],
    });
    // The column defaults of the real table.
    Object.assign(cardOf(1) ?? {}, {
      stability: 0,
      difficulty: 0,
      elapsed_days: 0,
      scheduled_days: 0,
      learning_steps: 0,
      reps: 0,
      lapses: 0,
      state: 0,
      last_review_at: null,
      updated_at: new Date().toISOString(),
    });
    vi.setSystemTime(new Date("2026-12-24T12:00:00.000Z"));
    const answer = () =>
      rateUnratedDueCards({
        ownerId: OWNER,
        quizId: QUIZ,
        results: [{ questionId: 1, correct: true }],
        since: new Date(),
      });
    await Promise.all([answer(), answer()]);
    await answer();
    expect(cardOf(1)?.reps).toBe(1);
    expect(db.rows("review_logs")).toHaveLength(1);
    expect(Date.parse(String(cardOf(1)?.due_at))).toBeGreaterThan(Date.now());
    expect(String(cardOf(1)?.due_at)).toContain("T15:00:00.000Z");
  });

  it("never opens a card for a question that has none", async () => {
    const results = [{ questionId: 1, correct: true }];
    await rateUnratedDueCards({ ownerId: OWNER, quizId: QUIZ, results, since: new Date() });
    expect(db.rows("review_cards")).toHaveLength(0);
  });
});
