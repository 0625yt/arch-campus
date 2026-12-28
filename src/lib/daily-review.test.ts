import { describe, expect, it } from "vitest";
import {
  buildDailyReview,
  buildTodaysReview,
  DAILY_MEMORY_LIMIT,
  type DueCard,
  pickTodaysCards,
} from "./daily-review";
import type { LoopItemView } from "./wrong-loop";

const now = Date.parse("2026-12-23T03:00:00.000Z");
const past = "2026-12-22T15:00:00.000Z";
const future = "2026-12-24T15:00:00.000Z";

function loop(over: Partial<LoopItemView>): LoopItemView {
  return {
    id: `p-${over.quizId ?? "q1"}-${over.questionId ?? 1}`,
    quizId: "q1",
    questionId: 1,
    topic: "집합",
    stage: "retry",
    dueAt: past,
    misses: 1,
    twinQuizId: null,
    twinQuestionId: null,
    quizTitle: "이산수학 1장",
    courseId: "c1",
    materialId: "m1",
    ...over,
  };
}

function card(over: Partial<DueCard>): DueCard {
  return {
    quizId: "q2",
    quizTitle: "운영체제 3장",
    questionId: 1,
    courseId: "c2",
    materialId: "m2",
    dueAt: past,
    ...over,
  };
}

describe("buildDailyReview", () => {
  it("puts the wrong-answer loop first, then due cards, one block per quiz", () => {
    const daily = buildDailyReview(
      [loop({ questionId: 1 }), loop({ questionId: 2 })],
      [card({ questionId: 1 }), card({ questionId: 2 }), card({ questionId: 3, dueAt: future })],
      new Map(),
      now,
    );
    expect(daily.total).toBe(4);
    expect(daily.blocks.map((block) => [block.kind, block.quizId, block.questionIds])).toEqual([
      ["retry", "q1", [1, 2]],
      ["memory", "q2", [1, 2]],
    ]);
    expect(daily.nextDueAt).toBe(future);
  });

  it("asks a question that is both a retry and a due card once, as the retry", () => {
    const daily = buildDailyReview(
      [loop({ quizId: "q1", questionId: 1 })],
      [card({ quizId: "q1", questionId: 1 }), card({ quizId: "q1", questionId: 2 })],
      new Map(),
      now,
    );
    expect(daily.total).toBe(2);
    expect(daily.blocks.map((block) => [block.kind, block.questionIds])).toEqual([
      ["retry", [1]],
      ["memory", [2]],
    ]);
  });

  it("asks a twin question that also has a due card once, as the twin", () => {
    const daily = buildDailyReview(
      [loop({ stage: "twin", twinQuizId: "tw", twinQuestionId: 7 })],
      [card({ quizId: "tw", questionId: 7 })],
      new Map(),
      now,
    );
    expect(daily.total).toBe(1);
    expect(daily.blocks.map((block) => [block.kind, block.quizId])).toEqual([["twin", "tw"]]);
  });

  it("counts twins still to be made and keeps a due card of a question in its twin step", () => {
    const daily = buildDailyReview(
      [loop({ stage: "twin" })],
      [card({ quizId: "q1", questionId: 1 })],
      new Map(),
      now,
    );
    expect(daily.waitingTwins).toBe(1);
    expect(daily.total).toBe(2);
    expect(daily.blocks.map((block) => block.kind)).toEqual(["memory"]);
  });

  it("puts memory blocks of a course with an exam this week first", () => {
    const daily = buildDailyReview(
      [],
      [
        card({ quizId: "big", questionId: 1 }),
        card({ quizId: "big", questionId: 2 }),
        card({ quizId: "exam", questionId: 1, courseId: "c9" }),
      ],
      new Map([["c9", { scopeMaterialIds: [] }]]),
      now,
    );
    expect(daily.blocks.map((block) => [block.quizId, block.inExam])).toEqual([
      ["exam", true],
      ["big", false],
    ]);
  });

  it("is empty when nothing is due", () => {
    const daily = buildDailyReview(
      [loop({ dueAt: future }), loop({ questionId: 2, stage: "graduated" })],
      [card({ dueAt: future })],
      new Map(),
      now,
    );
    expect(daily.total).toBe(0);
    expect(daily.blocks).toEqual([]);
  });
});

describe("today's share of a backlog", () => {
  const today = "2026-12-23T01:00:00.000Z";
  const backlog = (count: number, over: Partial<DueCard> = {}) =>
    Array.from({ length: count }, (_, i) => card({ questionId: i + 1, ...over }));

  it("deals 20 and says how many wait, then has more tomorrow", () => {
    const daily = buildTodaysReview([], backlog(33), new Map(), now);
    expect(daily.total).toBe(DAILY_MEMORY_LIMIT);
    expect(daily.held).toBe(13);
    expect(daily.nextDueAt).toBe("2026-12-23T15:00:00.000Z");
  });

  it("does not deal another pile once today's is done", () => {
    const done = backlog(20, { quizId: "q9", dueAt: future, lastReviewAt: today });
    const daily = buildTodaysReview([], [...done, ...backlog(13)], new Map(), now);
    expect(daily.total).toBe(0);
    expect(daily.held).toBe(13);
  });

  it("never holds back a question the wrong-answer loop asks, nor counts it", () => {
    const cards = [...backlog(20), card({ quizId: "q1", questionId: 1 })];
    const daily = buildTodaysReview([loop({})], cards, new Map(), now);
    expect(daily.total).toBe(21);
    expect(daily.held).toBe(0);
  });

  it("counts a memory card missed today, but not a retry answered today", () => {
    const answered = card({ quizId: "q1", dueAt: future, lastReviewAt: today });
    const heldWith = (item: Partial<LoopItemView>) =>
      pickTodaysCards(
        [loop({ dueAt: future, ...item })],
        [answered, ...backlog(20)],
        new Map(),
        now,
      ).held;
    // Asked as memory cards: first missed today, waiting for its twin since before, graduated.
    expect(heldWith({ stage: "retry", misses: 1 })).toBe(1);
    expect(heldWith({ stage: "twin", dueAt: "2026-12-25T15:00:00.000Z" })).toBe(1);
    expect(heldWith({ stage: "graduated", dueAt: past })).toBe(1);
    // Asked by the loop today: right moves to the twin in 4 days, wrong to tomorrow.
    expect(heldWith({ stage: "twin", dueAt: "2026-12-26T15:00:00.000Z" })).toBe(0);
    expect(heldWith({ stage: "retry", misses: 2, dueAt: "2026-12-23T15:00:00.000Z" })).toBe(0);
  });

  it("deals the oldest first", () => {
    const old = card({ quizId: "old", dueAt: "2026-12-01T15:00:00.000Z" });
    const { cards } = pickTodaysCards([], [...backlog(20), old], new Map(), now);
    expect(cards).toContain(old);
    expect(cards).toHaveLength(20);
  });
});
