import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemorySupabase } from "@/test/memory-supabase";

/**
 * End-to-end flow through the real route handlers (grade-one, twins) with an in-memory
 * database and a scripted model: miss → retry next day → twin 4 days later → graduate,
 * and a missed twin sending the original back to the start.
 */
const OWNER = "00000000-0000-4000-8000-000000000001";
const QUIZ = "00000000-0000-4000-8000-0000000000a1";
const EVIDENCE =
  "n+1개의 물건을 n개의 상자에 넣으면 적어도 한 상자에는 두 개 이상의 물건이 들어간다.";

const original = {
  id: 1,
  kind: "multiple-choice",
  difficulty: "보통",
  topic: "비둘기집 원리",
  stem: "정수 8개를 7로 나눈 나머지로 분류할 때 반드시 성립하는 것은?",
  passage: null,
  visual: null,
  choices: [
    { key: "A", text: "나머지가 모두 다르다" },
    { key: "B", text: "나머지가 같은 두 수가 있다" },
    { key: "C", text: "나머지가 0인 수가 있다" },
    { key: "D", text: "모든 수가 짝수다" },
  ],
  answer: "B",
  explanation: "나머지는 0~6의 7가지이고 수는 8개라 비둘기집 원리로 같은 나머지가 생겨요.",
  evidence: EVIDENCE,
  evidencePage: null,
  trapAnalysis: null,
  hint: null,
};

function twinJson(stem: string) {
  return JSON.stringify({
    rejected: false,
    reason: null,
    watermark: "이 자료는 학습 보조용이며, 직접 풀고 원문과 해설을 확인하세요.",
    questions: [
      {
        ...original,
        stem,
        choices: [
          { key: "A", text: "생일이 모두 다르다" },
          { key: "B", text: "모두 같은 달에 태어났다" },
          { key: "C", text: "같은 달에 태어난 두 사람이 있다" },
          { key: "D", text: "1월생이 반드시 있다" },
        ],
        answer: "C",
        explanation: "달은 12가지이고 사람은 13명이라 비둘기집 원리로 같은 달이 생겨요.",
      },
    ],
  });
}

let db = createMemorySupabase();
const generate = vi.fn();

vi.mock("@/lib/supabase/admin", () => ({ getAdminSupabase: () => db.client }));
vi.mock("@/lib/auth", () => ({
  getOwnerId: async () => OWNER,
  tryGetOwnerId: async () => OWNER,
  UnauthorizedError: class extends Error {},
}));
vi.mock("@/lib/ratelimit", () => ({ guardRateLimit: async () => null }));
vi.mock("@/lib/data/events", () => ({ listUpcomingEvents: async () => [] }));
vi.mock("@/lib/services/quiz-verifier", () => ({
  verifyQuizQuestions: async ({ questions }: { questions: unknown[] }) => ({
    kept: questions,
    dropped: [],
    technicalFailure: false,
    modelId: null,
    usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 },
  }),
}));
vi.mock("@/lib/claude", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/claude")>()),
  generate: (...args: unknown[]) => generate(...args),
  estimateCost: () => 0,
}));

const { POST: gradeOne } = await import("@/app/api/quiz/[id]/grade-one/route");
const { POST: makeTwins } = await import("@/app/api/review/twins/route");
const { POST: selfAssess } = await import("@/app/api/quiz/[id]/self-assess/route");
const { listLoopItems } = await import("./wrong-loop");
const { buildTodaySession } = await import("@/lib/wrong-loop");

let lastAttemptId = "";
async function accept(quizId: string, accepted: boolean) {
  const response = await selfAssess(
    new Request(`http://test/api/quiz/${quizId}/self-assess`, {
      method: "POST",
      body: JSON.stringify({ attemptId: lastAttemptId, questionId: 1, accepted }),
    }),
    { params: Promise.resolve({ id: quizId }) },
  );
  expect(response.status).toBe(200);
}

async function answer(quizId: string, choice: string) {
  const response = await gradeOne(
    new Request(`http://test/api/quiz/${quizId}/grade-one`, {
      method: "POST",
      body: JSON.stringify({ answer: { questionId: 1, choice } }),
    }),
    { params: Promise.resolve({ id: quizId }) },
  );
  const json = await response.json();
  expect(json.ok).toBe(true);
  lastAttemptId = json.attemptId;
  return json.result.correct as boolean;
}

const at = (iso: string) => vi.setSystemTime(new Date(iso));
const progress = () => db.rows("wrong_answer_progress");
const today = async () => buildTodaySession(await listLoopItems(OWNER), new Map(), Date.now());

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  db = createMemorySupabase({
    quizzes: [
      {
        id: QUIZ,
        owner_id: OWNER,
        material_id: "m1",
        course_id: "c1",
        title: "이산수학 1회",
        difficulty: "보통",
        question_count: 1,
        questions: [original],
        watermark: "w",
        model_id: "test",
        generation_id: null,
        mode: "generated",
      },
    ],
    materials: [
      {
        id: "m1",
        owner_id: OWNER,
        title: "이산수학 6장",
        full_text: `6장 비둘기집 원리\n${EVIDENCE}\n예제…`,
      },
    ],
  });
  generate.mockReset();
  generate.mockResolvedValue({
    text: twinJson("13명이 모였을 때 태어난 달에 대해 반드시 성립하는 것은?"),
    modelId: "claude-haiku-5-5",
    usage: { inputTokens: 10, outputTokens: 10, cacheReadTokens: 0, cacheCreationTokens: 0 },
  });
});

afterEach(() => vi.useRealTimers());

describe("wrong-answer graduation flow", () => {
  it("miss → same question next day → twin → graduated, resetting on a missed twin", async () => {
    // Day 1 (12-18 22:00 KST): missed.
    at("2026-12-18T13:00:00Z");
    expect(await answer(QUIZ, "A")).toBe(false);
    expect(progress()).toHaveLength(1);
    expect(progress()[0]).toMatchObject({ stage: "retry", topic: "비둘기집 원리", misses: 1 });
    expect(db.rows("review_cards")).toHaveLength(1);
    expect((await today()).total).toBe(0);

    // Right again the same evening: memory of the answer, not learning. No step forward.
    at("2026-12-18T14:00:00Z");
    expect(await answer(QUIZ, "B")).toBe(true);
    expect(progress()[0].stage).toBe("retry");

    // Day 2: the same question is due and answered right → twin step, 4 days later.
    at("2026-12-19T01:00:00Z");
    expect((await today()).blocks).toEqual([
      expect.objectContaining({ kind: "retry", quizId: QUIZ, questionIds: [1] }),
    ]);
    expect(await answer(QUIZ, "B")).toBe(true);
    expect(progress()[0]).toMatchObject({ stage: "twin", due_at: "2026-12-22T15:00:00.000Z" });

    // Day 6: the twin is due; making it spends one model call and links it.
    at("2026-12-23T01:00:00Z");
    expect((await today()).waitingTwins).toBe(1);
    const made = await (await makeTwins()).json();
    expect(made).toMatchObject({ ok: true, made: 1 });
    expect(generate).toHaveBeenCalledTimes(1);
    const twinQuiz = db.rows("quizzes").find((quiz) => quiz.mode === "twin");
    expect(twinQuiz).toBeDefined();
    expect(progress()[0]).toMatchObject({ twin_quiz_id: twinQuiz?.id, twin_question_id: 1 });
    expect(db.rows("generations")).toHaveLength(1);

    // Missing the twin sends the original back to the start, without a loop of its own.
    expect(await answer(twinQuiz?.id as string, "A")).toBe(false);
    expect(progress()).toHaveLength(1);
    expect(progress()[0]).toMatchObject({ stage: "retry", misses: 2 });

    // Day 7: original right → twin again (a new twin with other numbers).
    at("2026-12-24T01:00:00Z");
    expect(await answer(QUIZ, "B")).toBe(true);
    expect(progress()[0].stage).toBe("twin");

    // Day 11: new twin, answered right → graduated, and nothing left for today.
    at("2026-12-28T01:00:00Z");
    generate.mockResolvedValueOnce({
      text: twinJson("양말 5켤레 중 색이 4가지일 때 반드시 성립하는 것은 무엇인가?"),
      modelId: "claude-haiku-5-5",
      usage: { inputTokens: 10, outputTokens: 10, cacheReadTokens: 0, cacheCreationTokens: 0 },
    });
    expect(await (await makeTwins()).json()).toMatchObject({ ok: true, made: 1 });
    const second = db.rows("wrong_answer_progress")[0].twin_quiz_id as string;
    expect(second).not.toBe(twinQuiz?.id);
    expect(await answer(second, "C")).toBe(true);
    expect(progress()[0]).toMatchObject({ stage: "graduated" });
    expect((await today()).total).toBe(0);
  });

  it("does not ship a twin that repeats the original stem", async () => {
    at("2026-12-18T13:00:00Z");
    await answer(QUIZ, "A");
    at("2026-12-19T01:00:00Z");
    await answer(QUIZ, "B");
    at("2026-12-23T01:00:00Z");
    generate.mockResolvedValueOnce({
      text: twinJson(original.stem),
      modelId: "claude-haiku-5-5",
      usage: { inputTokens: 10, outputTokens: 10, cacheReadTokens: 0, cacheCreationTokens: 0 },
    });
    expect(await (await makeTwins()).json()).toMatchObject({ ok: true, made: 0 });
    expect(db.rows("quizzes").some((quiz) => quiz.mode === "twin")).toBe(false);
    expect(progress()[0]).toMatchObject({ stage: "twin", twin_quiz_id: null });
    // Billed even though nothing was shipped.
    expect(db.rows("generations")[0]).toMatchObject({ status: "rejected" });
  });

  it("does not attach a twin to a round that started while it was being made", async () => {
    at("2026-12-18T13:00:00Z");
    await answer(QUIZ, "A");
    at("2026-12-19T01:00:00Z");
    await answer(QUIZ, "B");
    at("2026-12-23T01:00:00Z");
    // While the model runs, the student misses the original and gets it right the next day.
    generate.mockImplementationOnce(async () => {
      await answer(QUIZ, "A");
      at("2026-12-24T01:00:00Z");
      await answer(QUIZ, "B");
      return {
        text: twinJson("13명이 모였을 때 태어난 달에 대해 반드시 성립하는 것은?"),
        modelId: "claude-haiku-5-5",
        usage: { inputTokens: 10, outputTokens: 10, cacheReadTokens: 0, cacheCreationTokens: 0 },
      };
    });
    expect(await (await makeTwins()).json()).toMatchObject({ ok: true, made: 0 });
    expect(progress()[0]).toMatchObject({ stage: "twin", twin_quiz_id: null, misses: 2 });
    // The unused twin quiz is removed, but the billed call is still recorded.
    expect(db.rows("quizzes").some((quiz) => quiz.mode === "twin")).toBe(false);
    expect(db.rows("generations")).toHaveLength(1);
  });

  it("keeps a missed twin out of the wrong-answer list and review cards", async () => {
    at("2026-12-18T13:00:00Z");
    await answer(QUIZ, "A");
    at("2026-12-19T01:00:00Z");
    await answer(QUIZ, "B");
    at("2026-12-23T01:00:00Z");
    await makeTwins();
    const twinId = db.rows("quizzes").find((quiz) => quiz.mode === "twin")?.id as string;
    await answer(twinId, "A");
    expect(db.rows("review_cards").filter((card) => card.quiz_id === twinId)).toHaveLength(0);
    const { listWrongItems } = await import("./attempts");
    const wrong = await listWrongItems({ ownerId: OWNER, sinceDays: null });
    expect(wrong.some((item) => item.quizId === twinId)).toBe(false);
  });

  it("follows the student's own acceptance of an answer graded wrong, and its undo", async () => {
    at("2026-12-18T13:00:00Z");
    await answer(QUIZ, "A");
    expect(progress()).toHaveLength(1);
    await accept(QUIZ, true);
    expect(progress()).toHaveLength(0);
    await accept(QUIZ, false);
    expect(progress()[0]).toMatchObject({ stage: "retry", misses: 1 });
  });

  it("keeps questions copied from an uploaded past exam out of the loop", async () => {
    db.rows("quizzes")[0].mode = "extracted";
    at("2026-12-18T13:00:00Z");
    await answer(QUIZ, "A");
    expect(progress()).toHaveLength(0);
  });
});
