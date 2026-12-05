import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Result = { data: unknown; error: { message: string } | null };
type Call = { table: string; op: string; payload?: unknown };

const calls: Call[] = [];
let reads: Record<string, Result> = {};

// Minimal chainable stand-in for the Supabase query builder. Reads resolve to
// the per-table result in `reads`; writes are recorded and succeed.
function builder(table: string) {
  let op = "select";
  let payload: unknown;
  const chain: Record<string, unknown> = {};
  const passthrough = ["select", "eq", "in", "order", "limit", "range"];
  for (const name of passthrough) chain[name] = () => chain;
  chain.update = (value: unknown) => {
    op = "update";
    payload = value;
    return chain;
  };
  chain.upsert = (value: unknown) => {
    op = "upsert";
    payload = value;
    return chain;
  };
  chain.insert = (value: unknown) => {
    calls.push({ table, op: "insert", payload: value });
    return Promise.resolve({ data: null, error: null });
  };
  const settle = (): Promise<Result> => {
    if (op === "select") return Promise.resolve(reads[table] ?? { data: null, error: null });
    calls.push({ table, op, payload });
    return Promise.resolve({ data: { id: "saved-id" }, error: null });
  };
  chain.maybeSingle = settle;
  chain.single = settle;
  return chain;
}

vi.mock("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => ({ from: (table: string) => builder(table) }),
}));

vi.mock("./quizzes", () => ({
  getQuizForSolving: async () => ({ questions: [{ id: 1 }] }),
  getExtractedExam: async () => null,
}));

const { upsertAttemptResults } = await import("./attempts");
const { rateReviewCard } = await import("./reviews");

const result = {
  questionId: 2,
  correct: true,
  submitted: "B",
  answer: "B",
  explanation: "",
  evidence: "",
} as unknown as Parameters<typeof upsertAttemptResults>[0]["newResults"][number];

beforeEach(() => {
  calls.length = 0;
  reads = {};
});

describe("read-before-write guards", () => {
  it("does not overwrite an attempt's earlier answers when reading them fails", async () => {
    reads.quiz_attempts = { data: null, error: { message: "connection reset" } };

    const saved = await upsertAttemptResults({
      ownerId: "owner",
      quizId: "quiz",
      attemptId: "attempt",
      newResults: [result],
    });

    expect(saved).toBeNull();
    expect(calls.filter((call) => call.table === "quiz_attempts")).toEqual([]);
  });

  it("still merges into an attempt when the earlier answers load", async () => {
    reads.quiz_attempts = {
      data: { results: [{ ...result, questionId: 1, correct: false }] },
      error: null,
    };

    const saved = await upsertAttemptResults({
      ownerId: "owner",
      quizId: "quiz",
      attemptId: "attempt",
      newResults: [result],
    });

    expect(saved?.total).toBe(2);
    expect(calls.some((call) => call.table === "quiz_attempts" && call.op === "update")).toBe(true);
  });

  it("does not reset a review card's memory state when reading it fails", async () => {
    reads.review_cards = { data: null, error: { message: "timeout" } };

    const card = await rateReviewCard({
      ownerId: "owner",
      quizId: "quiz",
      questionId: 1,
      rating: 3,
    });

    expect(card).toBeNull();
    expect(calls.filter((call) => call.table === "review_cards")).toEqual([]);
  });
});

describe("semester goal read", () => {
  it("throws instead of returning an empty goal when the read fails", async () => {
    const { getSemesterGoal } = await import("./semester-goals");
    reads.semester_goals = { data: null, error: { message: "timeout" } };
    await expect(getSemesterGoal({ ownerId: "owner", year: 2026, term: "fall" })).rejects.toThrow();
  });
});
