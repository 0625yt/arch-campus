import { beforeEach, describe, expect, it, vi } from "vitest";
import { OWN_AI_MAX_PROMPT_CHARS, type OwnAiRun } from "@/lib/own-ai-protocol";
import { quizVerifyItems } from "@/lib/services/quiz-verifier";

type Row = Record<string, unknown>;
const { db, generate, previous } = vi.hoisted(() => ({
  db: {} as Record<string, Record<string, unknown>[]>,
  generate: vi.fn(),
  previous: vi.fn(),
}));
vi.mock("@/lib/claude", async (original) => ({
  ...(await original<typeof import("@/lib/claude")>()),
  generate,
}));
vi.mock("@/lib/data/quizzes", () => ({ listPreviousQuizStems: previous }));
vi.mock("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => ({ from: (table: string) => fakeQuery(table) }),
}));

/** Just enough of the query builder to prove owner filters and unique ids. */
function fakeQuery(table: string) {
  db[table] ??= [];
  const filters: Array<(row: Row) => boolean> = [];
  let patch: Row | null = null;
  let inserted: Row[] | null = null;
  let error: { code: string; message: string } | null = null;
  let descending = false;
  const run = () => {
    if (error) return { data: null, error };
    if (inserted) return { data: inserted, error: null };
    const rows = db[table].filter((row) => filters.every((match) => match(row)));
    if (patch) for (const row of rows) Object.assign(row, patch);
    return { data: descending ? [...rows].reverse() : rows, error: null };
  };
  const query = {
    select: () => query,
    order: (_: string, options?: { ascending: boolean }) => {
      descending = options?.ascending === false;
      return query;
    },
    limit: () => query,
    eq: (key: string, value: unknown) => {
      filters.push((row) => row[key] === value);
      return query;
    },
    in: (key: string, values: unknown[]) => {
      filters.push((row) => values.includes(row[key]));
      return query;
    },
    update: (value: Row) => {
      patch = value;
      return query;
    },
    insert: (value: Row | Row[]) => {
      const rows = (Array.isArray(value) ? value : [value]).map((row) => ({
        id: crypto.randomUUID(),
        ...row,
      }));
      if (rows.some((row) => db[table].some((old) => old.id === row.id)))
        error = { code: "23505", message: "duplicate" };
      else {
        db[table].push(...rows);
        inserted = rows;
      }
      return query;
    },
    maybeSingle: async () => {
      const result = run();
      return { data: result.data?.[0] ?? null, error: result.error };
    },
    single: async () => {
      const result = run();
      return { data: result.data?.[0] ?? null, error: result.error };
    },
    // biome-ignore lint/suspicious/noThenProperty: Supabase query builders are intentionally awaitable.
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(run()).then(resolve),
  };
  return query;
}

import { OwnAiChatBody, stepOwnAiChat } from "./chat";
import { OwnAiQuizBody, stepOwnAiQuiz, verifyBatches } from "./quiz";
import { OwnAiSummaryBody, stepOwnAiSummary } from "./summary";

const owner = "00000000-0000-4000-8000-000000000001";
const stranger = "00000000-0000-4000-8000-000000000009";
const materialId = "00000000-0000-4000-8000-000000000002";
const threadId = "00000000-0000-4000-8000-000000000003";
const runId = "00000000-0000-4000-8000-000000000004";
const facts = [
  "문서 식별자는 각 원본을 구분하기 위해 기록한다.",
  "장비 점검은 실습 시작 전과 종료 후에 수행한다.",
  "인계 기록에는 완료한 작업과 남은 작업을 구분한다.",
  "관찰 메모에는 관찰하지 않은 원인을 추정해서 적지 않는다.",
  "검토 담당자는 접수 담당자와 다른 사람이어야 한다.",
  "이익은 같은 기간의 매출에서 비용을 뺀 금액이다.",
];
const stems = [
  "문서 번호는 어느 항목을 통해 각 원본을 식별하는 데 사용하는가요?",
  "실습 장비가 정상 작동하는지 확인하는 시점으로 적절한 것은 무엇인가요?",
  "인계할 때 완료하지 않은 작업을 어떻게 구분해서 전달해야 하나요?",
  "측정한 사실을 적는 관찰 메모에 포함해서는 안 되는 내용은 무엇인가요?",
  "자료 검토자의 역할을 접수 담당자와 분리하는 규칙을 고르세요.",
  "교육용 장부의 이익을 계산할 때 매출과 비용은 어떻게 사용하는가요?",
];
const summaryAnswer = (quote = "source-1") =>
  JSON.stringify({
    leadSentence: "실습 기록과 점검 규칙을 정리한 자료예요.",
    blocks: facts.slice(0, 5).map((fact) => ({ type: "para", content: fact, sourceQuote: quote })),
    keywords: ["식별자", "점검", "인계"],
    reviewSpots: [{ title: "점검 시점", why: "시작 전과 종료 후를 모두 기억해야 해요." }],
    watermark: "이 자료는 학습 보조용이므로 본인이 검토해야 합니다.",
  });
const question = (index: number, evidence = facts[index]) => ({
  id: index + 1,
  kind: "multiple-choice",
  difficulty: "보통",
  topic: `규칙 ${index + 1}`,
  stem: stems[index],
  evidence,
  evidencePage: 1,
  answer: "A",
  choices: [
    { key: "A", text: facts[index] },
    { key: "B", text: "원본을 삭제한다." },
    { key: "C", text: "확인 과정을 생략한다." },
    { key: "D", text: "추정한 값을 기록한다." },
  ],
  explanation: `원문에 명시된 규칙에 따르면 ${facts[index]}`,
});
const quizAnswer = (items: unknown[]) =>
  JSON.stringify({
    rejected: false,
    questions: items,
    watermark: "이 자료는 학습 보조용이므로 본인이 검토해야 합니다.",
  });
/** Reads the questions out of a check prompt and judges them, as a real model would. */
function judge(run: OwnAiRun, reject: (stem: string) => boolean = () => false) {
  const items = JSON.parse(run.prompt.match(/<input>\n([\s\S]*?)\n<\/input>/)?.[1] ?? "").items as {
    questionId: number;
    answer: string;
    stem: string;
  }[];
  return JSON.stringify({
    verdicts: items.map((item) => ({
      questionId: item.questionId,
      reason: "원문과 대조했어요.",
      citationSupported: true,
      correctChoiceKeys: [item.answer],
      answerSupported: true,
      explanationSupported: true,
      valid: !reject(item.stem),
    })),
  });
}

beforeEach(() => {
  for (const key of Object.keys(db)) delete db[key];
  generate.mockReset();
  previous.mockReset().mockResolvedValue([]);
  db.materials = [
    {
      id: materialId,
      owner_id: owner,
      course_id: null,
      title: "실습 기록",
      type: "lecture",
      full_text: `=== Page 1 ===\n${facts.join("\n")}`,
      page_count: 1,
      mime_type: "application/pdf",
    },
  ];
});

describe("own AI summary", () => {
  const step = (outputs: Record<string, string>, ownerId = owner, extra = {}) =>
    stepOwnAiSummary(
      ownerId,
      OwnAiSummaryBody.parse({ provider: "claude", materialId, outputs, ...extra }),
    );

  it("hands out a prompt, checks the answer, then saves it to the account", async () => {
    const first = await step({});
    if (first.status !== "pending") throw new Error("expected a prompt");
    expect(first.runs).toHaveLength(1);
    expect(first.runs[0].prompt).toContain(facts[0]);
    const done = await step({ [first.runs[0].id]: summaryAnswer() });
    expect(done.status).toBe("done");
    expect(db.materials[0]).toMatchObject({ summary_model_id: "own:claude" });
    expect(JSON.stringify(db.materials[0].summary_payload)).toContain(facts[0]);
    expect(generate).not.toHaveBeenCalled();
  });

  it("asks once more for an unreadable or uncited answer and keeps the old summary on failure", async () => {
    db.materials[0].summary_payload = "old";
    const first = await step({});
    if (first.status !== "pending") throw new Error("expected a prompt");
    const { id } = first.runs[0];
    const repair = await step({ [id]: summaryAnswer("source-999") });
    if (repair.status !== "pending") throw new Error("expected a repair");
    expect(repair.runs[0].id).toBe(`${id}-r`);
    const failed = await step({ [id]: "잘린 답", [`${id}-r`]: "{" });
    expect(failed).toMatchObject({ status: "error", discardOutputs: true });
    expect(db.materials[0].summary_payload).toBe("old");
  });

  it("splits a long material and saves only when every region is answered", async () => {
    db.materials[0].full_text = Array.from(
      { length: 20 },
      (_, i) => `=== Page ${i + 1} ===\n${facts.join("\n")}\n`,
    ).join("");
    const first = await step({});
    if (first.status !== "pending") throw new Error("expected prompts");
    expect(first.runs).toHaveLength(3);
    const [a, b, c] = first.runs;
    const partial = await step({ [a.id]: summaryAnswer(), [b.id]: summaryAnswer() });
    expect(partial).toMatchObject({ status: "pending", done: 2, total: 3 });
    const done = await step({
      [a.id]: summaryAnswer(),
      [b.id]: summaryAnswer(),
      [c.id]: summaryAnswer(),
    });
    expect(done.status).toBe("done");
  });

  it("ignores answers written for other options or an older text", async () => {
    const first = await step({});
    if (first.status !== "pending") throw new Error("expected a prompt");
    const outputs = { [first.runs[0].id]: summaryAnswer() };
    expect((await step(outputs, owner, { intentNote: "표로 정리" })).status).toBe("pending");
    db.materials[0].full_text = `${facts.join("\n")}\n바뀐 본문`;
    expect((await step(outputs)).status).toBe("pending");
  });

  it("refuses another student's material and a summary already being made", async () => {
    expect(await step({}, stranger)).toMatchObject({ status: "error", httpStatus: 404 });
    db.jobs = [
      { id: "j", owner_id: owner, material_id: materialId, tool: "summarize", status: "running" },
    ];
    expect(await step({})).toMatchObject({ status: "error", httpStatus: 409 });
  });
});

describe("own AI quiz", () => {
  const step = (outputs: Record<string, string>, ownerId = owner, request: Row = {}) =>
    stepOwnAiQuiz(
      ownerId,
      OwnAiQuizBody.parse({
        provider: "codex",
        materialId,
        runId,
        outputs,
        request: { count: 3, difficulty: "보통", ...request },
      }),
    );
  /** Answers every prompt until the server stops asking. */
  async function drive(answer: (run: OwnAiRun) => string) {
    const outputs: Record<string, string> = {};
    for (let i = 0; i < 10; i++) {
      const result = await step(outputs);
      if (result.status !== "pending") return { result, outputs };
      for (const run of result.runs) outputs[run.id] = answer(run);
    }
    throw new Error("never finished");
  }

  it("drafts, checks and saves once, even when the last response is lost", async () => {
    const { result, outputs } = await drive((run) =>
      run.id.startsWith("v-") ? judge(run) : quizAnswer([0, 1, 2, 3].map((i) => question(i))),
    );
    expect(result).toMatchObject({
      status: "done",
      result: { quizId: runId, requested: 3, generated: 3 },
    });
    expect(db.quizzes[0]).toMatchObject({ owner_id: owner, model_id: "own:codex" });
    expect(db.generations[0]).toMatchObject({ cost_usd: 0, payload: { ownAi: true } });
    expect(await step(outputs)).toMatchObject({ status: "done", result: { quizId: runId } });
    expect(db.quizzes).toHaveLength(1);
    expect(generate).not.toHaveBeenCalled();
  });

  it("drops invented quotes and rejected answers, asks for a top-up, and reports the shortfall", async () => {
    const asked: string[] = [];
    const { result } = await drive((run) => {
      asked.push(run.id[0]);
      if (run.id.startsWith("v-")) return judge(run, (stem) => stem === stems[1]);
      if (run.id.startsWith("t-")) return quizAnswer([question(1)]);
      return quizAnswer([question(0), question(2, "자료에 전혀 없는 꾸며낸 인용문이에요.")]);
    });
    expect(asked).toEqual(["g", "t", "v"]);
    expect(result).toMatchObject({ status: "done", result: { requested: 3, generated: 1 } });
    expect((db.quizzes[0].questions as Row[]).map((q) => q.stem)).toEqual([stems[0]]);
  });

  it("saves nothing when the check cannot be read twice", async () => {
    const { result } = await drive((run) =>
      run.id.startsWith("v-") ? "모르겠어요" : quizAnswer([0, 1, 2, 3].map((i) => question(i))),
    );
    expect(result).toMatchObject({ status: "error", discardOutputs: true });
    expect(db.quizzes).toHaveLength(0);
  });

  it("keeps other students' materials and quizzes out of reach", async () => {
    expect(await step({}, stranger)).toMatchObject({ status: "error", httpStatus: 404 });
    db.quizzes = [{ id: runId, owner_id: stranger, question_count: 3 }];
    expect((await step({})).status).toBe("pending");
  });

  it("leaves exam papers and exam files to the server's AI", async () => {
    expect(await step({}, owner, { style: "paper" })).toMatchObject({ httpStatus: 422 });
    db.materials[0].type = "exam";
    expect(await step({})).toMatchObject({ httpStatus: 422 });
  });
});

describe("own AI quiz check batches", () => {
  const grounded = (count: number, passageChars: number) =>
    Array.from({ length: count }, (_, index) => ({
      question: { ...question(index % 6), id: index + 1, passage: "가".repeat(passageChars) },
      sourceContext: "나".repeat(8_000),
    })) as Parameters<typeof verifyBatches>[0];

  it("splits long passages so every check fits the desktop app's prompt limit", () => {
    const batches = verifyBatches(grounded(20, 3_500));
    expect(batches.length).toBeGreaterThan(1);
    expect(batches.flat().map(({ question: q }) => q.id)).toEqual(
      Array.from({ length: 20 }, (_, index) => index + 1),
    );
    for (const batch of batches)
      expect(JSON.stringify(quizVerifyItems(batch)).length).toBeLessThan(OWN_AI_MAX_PROMPT_CHARS);
  });

  it("still groups short questions by twenty", () => {
    expect(
      verifyBatches(grounded(21, 0).map((q) => ({ ...q, sourceContext: "짧음" }))).map(
        (b) => b.length,
      ),
    ).toEqual([20, 1]);
  });
});

describe("own AI chat", () => {
  const step = (outputs: Record<string, string>, ownerId = owner) =>
    stepOwnAiChat(
      ownerId,
      OwnAiChatBody.parse({
        provider: "gemini",
        threadId,
        runId,
        message: "점검은 언제 하나요?",
        outputs,
      }),
    );
  beforeEach(() => {
    db.chat_threads = [
      {
        id: threadId,
        owner_id: owner,
        material_id: materialId,
        title: "대화",
        material_full_text: facts.join("\n"),
        material_snapshot_chars: 200,
      },
    ];
  });

  it("saves the question and answer together, once", async () => {
    const first = await step({});
    if (first.status !== "pending") throw new Error("expected a prompt");
    expect(first.runs[0].prompt).toContain("점검은 언제 하나요?");
    expect(db.chat_messages ?? []).toHaveLength(0);
    const answer =
      '시작 전과 종료 후에 해요.\n[CITATIONS]{"items":[{"page":1,"quote":"장비 점검은"}]}';
    const done = await step({ answer });
    expect(done).toMatchObject({ status: "done", result: { body: "시작 전과 종료 후에 해요." } });
    expect((await step({ answer })).status).toBe("done");
    expect(db.chat_messages.map((row) => row.role)).toEqual(["user", "assistant"]);
    expect(
      (db.chat_messages[1].created_at as string) > (db.chat_messages[0].created_at as string),
    ).toBe(true);
  });

  it("refuses another student's conversation and an empty answer", async () => {
    expect(await step({}, stranger)).toMatchObject({ httpStatus: 404 });
    expect(await step({ answer: "  " })).toMatchObject({ httpStatus: 422, discardOutputs: true });
  });
});
