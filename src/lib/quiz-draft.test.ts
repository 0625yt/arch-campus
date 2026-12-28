import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearDraft, draftForQuestions, type QuizDraft, readDraft, writeDraft } from "./quiz-draft";

const DAY = 86_400_000;
const KEY = "arch-quiz-draft:q1";
const draft: QuizDraft = {
  answers: { 1: "2" },
  flagged: {},
  stepResults: {},
  stepIndex: 1,
  elapsedMs: 5000,
};

/** A plain object, so Object.keys lists the stored names as it does on real storage. */
function fakeStorage() {
  type Store = Record<string, string>;
  const store: Store = Object.create({
    getItem(this: Store, name: string) {
      return Object.hasOwn(this, name) ? this[name] : null;
    },
    setItem(this: Store, name: string, value: string) {
      this[name] = value;
    },
    removeItem(this: Store, name: string) {
      delete this[name];
    },
  });
  return store;
}

describe("quiz draft", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-23T03:00:00.000Z") });
    vi.stubGlobal("window", { localStorage: fakeStorage() });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("brings an ordinary quiz back for two weeks, then drops it", () => {
    writeDraft(KEY, draft);
    expect(readDraft(KEY, true, Date.now() + 13 * DAY)).toMatchObject(draft);
    expect(readDraft(KEY, true, Date.now() + 15 * DAY)).toBeNull();
    expect(Object.keys(window.localStorage)).toEqual([]);
  });

  it("brings a review session back only on the same day", () => {
    writeDraft(KEY, draft);
    expect(readDraft(KEY, false)).toMatchObject(draft);
    expect(readDraft(KEY, false, Date.now() + DAY)).toBeNull();
  });

  it("ignores damaged data and leaves other keys alone", () => {
    window.localStorage.setItem(KEY, "{oops");
    window.localStorage.setItem("other", "x");
    expect(readDraft(KEY, true)).toBeNull();
    expect(Object.keys(window.localStorage)).toEqual(["other"]);
  });

  it("is gone once cleared", () => {
    writeDraft(KEY, draft);
    clearDraft(KEY);
    expect(readDraft(KEY, true)).toBeNull();
  });

  it("keeps solving possible when storage is blocked", () => {
    vi.stubGlobal("window", {
      get localStorage() {
        throw new Error("denied");
      },
    });
    expect(() => writeDraft(KEY, draft)).not.toThrow();
    expect(readDraft(KEY, true)).toBeNull();
  });
});

describe("a review pile that got smaller", () => {
  const saved: QuizDraft = {
    ...draft,
    answers: { 1: "A", 2: "B" },
    stepResults: { 1: { correct: true } },
    stepIndex: 1,
    attemptId: "attempt",
  };

  it("keeps the answer picked for a question still in the pile", () => {
    expect(draftForQuestions(saved, [2, 3])).toMatchObject({
      answers: { 2: "B" },
      stepResults: {},
      stepIndex: 0,
      attemptId: null,
    });
  });

  it("carries the attempt on when a graded question is still there", () => {
    expect(draftForQuestions(saved, [1, 2])).toMatchObject({ stepIndex: 1, attemptId: "attempt" });
  });

  it("starts fresh when nothing of the draft is left", () => {
    expect(draftForQuestions(saved, [3, 4])).toBeNull();
  });
});
