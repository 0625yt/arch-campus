import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemorySupabase } from "@/test/memory-supabase";

const OWNER = "00000000-0000-4000-8000-000000000001";
const QUIZ_A = "00000000-0000-4000-8000-0000000000a1";
const QUIZ_B = "00000000-0000-4000-8000-0000000000b2";

let db = createMemorySupabase();
const inCalls: Array<{ table: string; column: string; values: unknown[] }> = [];

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => ({
    from(table: string) {
      const builder = db.client.from(table);
      const original = builder.in.bind(builder);
      builder.in = (column: string, values: unknown[]) => {
        inCalls.push({ table, column, values });
        return original(column, values);
      };
      return builder;
    },
  }),
}));

const { listWrongItems } = await import("./attempts");

function question(id: number) {
  return {
    id,
    kind: "multiple-choice",
    difficulty: "보통",
    topic: `주제 ${id}`,
    stem: `문제 ${id}`,
    passage: null,
    visual: null,
    choices: [
      { key: "A", text: "가" },
      { key: "B", text: "나" },
    ],
    answer: "A",
    explanation: "해설",
    evidence: "근거",
    evidencePage: null,
    trapAnalysis: null,
    hint: null,
  };
}

function quiz(id: string) {
  return {
    id,
    owner_id: OWNER,
    material_id: null,
    course_id: null,
    title: id === QUIZ_A ? "A 세트" : "B 세트",
    mode: "generated",
    questions: [question(1), question(2)],
  };
}

function wrong(questionId: number) {
  return {
    questionId,
    kind: "multiple-choice",
    correct: false,
    answer: "A",
    submitted: "B",
    explanation: "해설",
  };
}

beforeEach(() => {
  inCalls.length = 0;
  db = createMemorySupabase({
    quizzes: [quiz(QUIZ_A), quiz(QUIZ_B)],
    quiz_attempts: [
      {
        id: "attempt-a",
        owner_id: OWNER,
        quiz_id: QUIZ_A,
        score: 0,
        total: 2,
        created_at: "2026-12-20T00:00:00Z",
        results: [wrong(1), wrong(2)],
      },
      {
        id: "attempt-b",
        owner_id: OWNER,
        quiz_id: QUIZ_B,
        score: 1,
        total: 2,
        created_at: "2026-12-21T00:00:00Z",
        results: [wrong(1)],
      },
    ],
  });
});

describe("listWrongItems with quizIds", () => {
  it("reads only the listed quizzes' attempts and returns only their wrong answers", async () => {
    const items = await listWrongItems({ ownerId: OWNER, quizIds: [QUIZ_A], sinceDays: null });
    expect(items.map((item) => `${item.quizId}:${item.questionId}`).sort()).toEqual([
      `${QUIZ_A}:1`,
      `${QUIZ_A}:2`,
    ]);
    expect(inCalls).toContainEqual({
      table: "quiz_attempts",
      column: "quiz_id",
      values: [QUIZ_A],
    });
  });

  it("returns nothing without a query for an empty quiz list", async () => {
    expect(await listWrongItems({ ownerId: OWNER, quizIds: [], sinceDays: null })).toEqual([]);
    expect(inCalls).toEqual([]);
  });

  it("still reads every quiz when no list is given", async () => {
    const items = await listWrongItems({ ownerId: OWNER, sinceDays: null });
    expect(new Set(items.map((item) => item.quizId))).toEqual(new Set([QUIZ_A, QUIZ_B]));
  });
});
