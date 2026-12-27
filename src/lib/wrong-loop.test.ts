import { describe, expect, it } from "vitest";
import {
  acceptedLoopState,
  buildTodaySession,
  groupLoopByTopic,
  kstDayStart,
  type LoopItemView,
  type LoopState,
  nextLoopState,
  orderLoopItems,
  shuffledOrder,
  TWIN_DELAY_DAYS,
} from "./wrong-loop";

// 2026-12-18 22:00 KST
const at = new Date("2026-12-18T13:00:00Z");
const tomorrow = "2026-12-18T15:00:00.000Z"; // 12-19 00:00 KST

describe("nextLoopState", () => {
  it("opens the loop on a miss, due from the next KST day", () => {
    const next = nextLoopState(null, { correct: false, at, via: "original" });
    expect(next).toMatchObject({ stage: "retry", dueAt: tomorrow, misses: 1 });
  });

  it("ignores a right answer on a question that was never missed", () => {
    expect(nextLoopState(null, { correct: true, at, via: "original" })).toBeNull();
  });

  it("does not advance a retry answered right before its day", () => {
    const retry = nextLoopState(null, { correct: false, at, via: "original" }) as LoopState;
    const sameEvening = new Date("2026-12-18T14:00:00Z");
    expect(nextLoopState(retry, { correct: true, at: sameEvening, via: "original" })).toBeNull();
  });

  it("walks miss → retry → twin → graduated, and any miss resets", () => {
    let state = nextLoopState(null, { correct: false, at, via: "original" }) as LoopState;
    const day2 = new Date("2026-12-19T01:00:00Z");
    state = nextLoopState(state, { correct: true, at: day2, via: "original" }) as LoopState;
    expect(state.stage).toBe("twin");
    expect(state.dueAt).toBe(kstDayStart(day2, TWIN_DELAY_DAYS));

    // The original answered right again does not graduate it: only the twin does.
    const day6 = new Date(Date.parse(state.dueAt) + 3600_000);
    expect(nextLoopState(state, { correct: true, at: day6, via: "original" })).toBeNull();

    const linked = { ...state, twinQuizId: "twin-quiz", twinQuestionId: 1 };
    const missed = nextLoopState(linked, { correct: false, at: day6, via: "twin" }) as LoopState;
    expect(missed).toMatchObject({ stage: "retry", misses: 2, twinQuizId: "twin-quiz" });
    // Back to "twin" later clears the old link, so the next round gets a fresh twin.
    const later = new Date(Date.parse(missed.dueAt) + 3600_000);
    expect(nextLoopState(missed, { correct: true, at: later, via: "original" })).toMatchObject({
      stage: "twin",
      twinQuizId: null,
    });

    const graduated = nextLoopState(linked, { correct: true, at: day6, via: "twin" });
    expect(graduated).toMatchObject({ stage: "graduated", graduatedAt: day6.toISOString() });

    // A graduated question missed later starts over.
    expect(nextLoopState(graduated, { correct: false, at: day6, via: "original" })).toMatchObject({
      stage: "retry",
      graduatedAt: null,
      misses: 2,
    });
  });
});

describe("acceptedLoopState", () => {
  const retry = nextLoopState(null, { correct: false, at, via: "original" }) as LoopState;
  it("closes a loop opened by a single miss the student accepted as right", () => {
    expect(acceptedLoopState(retry, at, "original")).toBe("delete");
  });
  it("moves an earlier-missed question on to its twin", () => {
    const again = { ...retry, misses: 2 };
    expect(acceptedLoopState(again, at, "original")).toMatchObject({ stage: "twin", misses: 1 });
  });
  it("graduates when the accepted answer was on the twin", () => {
    const reset = { ...retry, misses: 2, twinQuizId: "tq", twinQuestionId: 1 };
    expect(acceptedLoopState(reset, at, "twin")).toMatchObject({ stage: "graduated", misses: 1 });
  });
  it("leaves other stages alone", () => {
    expect(acceptedLoopState({ ...retry, stage: "twin" }, at, "original")).toBeNull();
  });
});

describe("shuffledOrder", () => {
  const choices = ["A", "B", "C", "D"];
  it("is stable for one seed and keeps every item", () => {
    expect(shuffledOrder(choices, "d1:q1")).toEqual(shuffledOrder(choices, "d1:q1"));
    expect([...shuffledOrder(choices, "d1:q1")].sort()).toEqual(choices);
  });
  it("changes the order across seeds", () => {
    const orders = new Set(
      Array.from({ length: 12 }, (_, i) => shuffledOrder(choices, `day${i}`).join("")),
    );
    expect(orders.size).toBeGreaterThan(3);
  });
});

function item(overrides: Partial<LoopItemView>): LoopItemView {
  return {
    id: "p1",
    quizId: "quiz-1",
    questionId: 1,
    topic: "비둘기집 원리",
    stage: "retry",
    dueAt: "2026-12-18T00:00:00Z",
    misses: 1,
    twinQuizId: null,
    twinQuestionId: null,
    quizTitle: "이산수학 1회",
    courseId: "math",
    materialId: "m1",
    ...overrides,
  };
}

describe("today session", () => {
  const now = at.getTime();

  it("groups due retries by quiz, linked twins by twin quiz, and counts missing twins", () => {
    const session = buildTodaySession(
      [
        item({ id: "a", questionId: 1 }),
        item({ id: "b", questionId: 2 }),
        item({ id: "c", questionId: 3, stage: "twin" }),
        item({ id: "d", questionId: 4, stage: "twin", twinQuizId: "tq", twinQuestionId: 1 }),
        item({ id: "e", questionId: 5, dueAt: "2026-12-20T00:00:00Z" }),
        item({ id: "f", questionId: 6, stage: "graduated" }),
      ],
      new Map(),
      now,
    );
    expect(session.total).toBe(4);
    expect(session.waitingTwins).toBe(1);
    expect(session.blocks).toEqual([
      expect.objectContaining({ kind: "retry", quizId: "quiz-1", questionIds: [1, 2] }),
      expect.objectContaining({ kind: "twin", quizId: "tq", questionIds: [1] }),
    ]);
    expect(session.nextDueAt).toBe("2026-12-20T00:00:00Z");
  });

  it("puts an exam course's in-scope questions first (D-7)", () => {
    const items = [
      item({ id: "other", courseId: "history", misses: 5 }),
      item({ id: "outside", materialId: "m9", misses: 3 }),
      item({ id: "inside", materialId: "m1", misses: 1 }),
    ];
    const ordered = orderLoopItems(items, new Map([["math", { scopeMaterialIds: ["m1"] }]]));
    expect(ordered.map((i) => i.id)).toEqual(["inside", "outside", "other"]);
  });

  it("groups the note by topic with stage counts", () => {
    const topics = groupLoopByTopic(
      [
        item({ id: "a" }),
        item({ id: "b", stage: "twin", dueAt: "2026-12-22T00:00:00Z", misses: 2 }),
        item({ id: "c", stage: "graduated" }),
        item({ id: "d", topic: "귀납법", courseId: "math" }),
      ],
      new Map([["math", { scopeMaterialIds: [] }]]),
      now,
    );
    expect(topics[0]).toMatchObject({
      topic: "비둘기집 원리",
      remaining: 2,
      dueNow: 1,
      retry: 1,
      twin: 1,
      graduated: 1,
      misses: 4,
      inExam: true,
    });
    expect(topics[1]).toMatchObject({ topic: "귀납법", remaining: 1 });
  });
});
