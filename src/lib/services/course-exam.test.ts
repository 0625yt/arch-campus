import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyExamProfile } from "@/lib/course-exam";
import type { QuizQuestionT } from "@/lib/schemas";
import { assessExamQuestion, buildExamPractice } from "./course-exam";

const { generate, draft, writes } = vi.hoisted(() => ({
  generate: vi.fn(),
  draft: vi.fn(),
  writes: [] as unknown[],
}));
vi.mock("@/lib/claude", async (original) => ({
  ...(await original<typeof import("@/lib/claude")>()),
  generate,
}));
vi.mock("@/lib/services/quiz", async (original) => ({
  ...(await original<typeof import("@/lib/services/quiz")>()),
  runQuizGeneration: draft,
}));
vi.mock("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => ({
    from: () => ({
      insert: (r: unknown) => {
        writes.push(r);
        return {
          select: () => ({ single: async () => ({ data: { id: "generation" }, error: null }) }),
        };
      },
    }),
  }),
}));
const materialId = "00000000-0000-4000-8000-000000000001";
const item = {
  number: 2,
  label: "한 문장의 주제문 쓰기",
  points: 3,
  answerFormat: "sentence" as const,
  sourceRequirement: "4주차 1. 사실적 읽기 방법",
  materialIds: [materialId],
};
const text =
  "=== Page 6 ===\n주제문은 글쓴이의 핵심 주장을 주어와 서술어를 갖춘 한 문장으로 표현한다. 자신의 의견을 덧붙이지 않는다.";
const sources = [
  {
    materialId,
    title: "4.1. 사실적 읽기 방법",
    fullText: text,
    pageCount: 6,
    type: "lecture",
    readable: true,
  },
];
const question: QuizQuestionT = {
  id: 1,
  kind: "essay",
  difficulty: "보통",
  topic: "주제문",
  stem: "제시된 글의 핵심 주장을 한 문장의 주제문으로 쓰시오.",
  passage: "이 글은 모든 학습자의 의견을 존중해야 한다고 주장한다.",
  answer: "모든 학습자의 의견은 존중되어야 한다.",
  explanation: "글쓴이의 주장을 주어와 서술어를 갖춘 한 문장으로 표현한다.",
  evidence: "주제문은 글쓴이의 핵심 주장을 주어와 서술어를 갖춘 한 문장으로 표현한다.",
};
const usage = { inputTokens: 10, outputTokens: 10, cacheReadTokens: 0, cacheCreationTokens: 0 };
beforeEach(() => {
  vi.clearAllMocks();
  writes.length = 0;
  generate.mockResolvedValue({
    text: JSON.stringify({
      matchesSkill: true,
      matchesFormat: true,
      sourceSufficient: true,
      answerComplete: true,
      reason: "자료 내 기준과 요구 능력에 맞음",
      studyFocus: ["글쓴이의 주장과 자신의 의견을 구별해보세요."],
      answerChecks: ["주어와 서술어를 갖춘 한 문장인지 점검하세요."],
    }),
    usage,
    modelId: "claude-haiku-4-5",
  });
  draft.mockResolvedValue({
    ok: true,
    quiz: { questions: [question] },
    usage,
    costUsd: 0.01,
    modelId: "claude-haiku-4-5",
  });
});
describe("exam requirement verification", () => {
  it("bounds extra display guidance without relaxing any correctness verdict", async () => {
    generate.mockResolvedValue({
      text: JSON.stringify({
        matchesSkill: true,
        matchesFormat: true,
        sourceSufficient: true,
        answerComplete: false,
        reason: "답안의 필수 조건이 부족함",
        studyFocus: ["주제와 자신의 의견을 구분한다."],
        answerChecks: Array.from({ length: 6 }, (_, n) => `답안의 ${n + 1}번째 조건을 확인한다.`),
      }),
      usage,
      modelId: "claude-haiku-4-5",
    });
    const judged = await assessExamQuestion(item, question, sources);
    expect(judged.verdict.answerChecks).toHaveLength(4);
    expect(judged.verdict.answerComplete).toBe(false);
  });
  it("meters malformed judge responses and rejects the question with a readable error", async () => {
    generate.mockResolvedValue({ text: "{}", usage, modelId: "claude-haiku-4-5" });
    await expect(
      buildExamPractice({
        ownerId: "test",
        courseId: "test",
        profile: { ...emptyExamProfile(), totalPoints: 3, items: [item] },
        materials: sources,
        allowPartial: false,
      }),
    ).rejects.toThrow("검수 응답 형식을 확인하지 못했어요");
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ status: "rejected", input_tokens: 10, output_tokens: 10 });
  });
  it("preserves verified slots across a failed run and only regenerates the missing slot", async () => {
    const second = {
      ...item,
      number: 3,
      label: "관찰과 해석 비교하기",
      answerFormat: "paragraph" as const,
    };
    const profile = { ...emptyExamProfile(), totalPoints: 6, items: [item, second] };
    const secondQuestion = {
      ...question,
      stem: "관찰 사실과 개인의 해석이 어떻게 다른지 한 문단으로 설명하시오.",
      answer: "관찰은 확인한 사실이고 해석은 그 사실에 대한 개인의 판단이다.",
    };
    const stored = new Map<number, { question: QuizQuestionT; modelId: string }>();
    const cache = {
      load: vi.fn(async (i: typeof item) => stored.get(i.number) ?? null),
      save: vi.fn(async (i: typeof item, _s: unknown, q: QuizQuestionT, modelId: string) => {
        stored.set(i.number, { question: q, modelId });
      }),
      forget: vi.fn(async (i: typeof item) => {
        stored.delete(i.number);
      }),
    };
    draft.mockImplementation(async ({ scope }: { scope: string }) =>
      scope === second.label
        ? { ok: false, error: "상위 호출 실패" }
        : {
            ok: true,
            quiz: { questions: [question] },
            usage,
            costUsd: 0.01,
            modelId: "claude-haiku-4-5",
          },
    );
    await expect(
      buildExamPractice({
        ownerId: "test",
        courseId: "test",
        profile,
        materials: sources,
        allowPartial: false,
        cache,
      }),
    ).rejects.toThrow("상위 호출 실패");
    expect(stored.has(2)).toBe(true);
    expect(stored.has(3)).toBe(false);
    draft.mockReset();
    draft.mockResolvedValue({
      ok: true,
      quiz: { questions: [secondQuestion] },
      usage,
      costUsd: 0.01,
      modelId: "claude-haiku-4-5",
    });
    const built = await buildExamPractice({
      ownerId: "test",
      courseId: "test",
      profile,
      materials: sources,
      allowPartial: false,
      cache,
    });
    expect(draft).toHaveBeenCalledTimes(1);
    expect(built.cacheHits).toBe(1);
    expect(built.questions.map((q) => q.id)).toEqual([2, 3]);
  });
  it("keeps original total and ordinals when the user explicitly selects a practice subset", async () => {
    const built = await buildExamPractice({
      ownerId: "test",
      courseId: "test",
      profile: {
        ...emptyExamProfile(),
        totalPoints: 7,
        items: [item, { ...item, number: 8, points: 4, label: "추가 비교", materialIds: [] }],
      },
      materials: sources,
      allowPartial: false,
      selectedNumbers: [2],
    });
    expect(built.report).toMatchObject({
      totalPoints: 7,
      generatedPoints: 3,
      missing: [{ number: 8, reason: "이번 연습에서 제외" }],
    });
  });
  it("rejects a numerically incorrect answer even if the semantic judge approves", async () => {
    generate.mockResolvedValueOnce({
      text: JSON.stringify({
        matchesSkill: true,
        matchesFormat: true,
        sourceSufficient: true,
        answerComplete: true,
        reason: "검토",
        studyFocus: ["산술식 검토"],
        answerChecks: ["계산값 확인"],
        requiresCalculation: true,
        calculationChecks: [{ expression: "2+2", expected: "5" }],
      }),
      modelId: "claude-haiku-4-5",
      usage,
    });
    const checked = await assessExamQuestion(
      { ...item, answerFormat: "short" },
      { ...question, kind: "short-answer", answer: "5" },
      sources,
    );
    expect(checked.verdict.answerComplete).toBe(false);
    expect(checked.verdict.reason).toContain("검산");
  });
  it("rejects multiple-choice substitution for a one-sentence writing task without an AI call", async () => {
    await expect(
      assessExamQuestion(item, { ...question, kind: "multiple-choice" }, sources),
    ).rejects.toThrow("유형");
    expect(generate).not.toHaveBeenCalled();
  });
  it("rejects a missing requested format and an answer containing several sentences", async () => {
    await expect(
      assessExamQuestion(
        item,
        { ...question, stem: "주제문의 일반적인 특징을 설명하세요." },
        sources,
      ),
    ).rejects.toThrow("한 문장");
    await expect(
      assessExamQuestion(item, { ...question, answer: "첫째 문장이다. 둘째 문장이다." }, sources),
    ).rejects.toThrow("한 문장");
  });
  it("requires evidence located in the selected source, with a computed source page", async () => {
    await expect(
      assessExamQuestion(
        item,
        { ...question, evidence: "이 문장은 실제 자료에 없는 조작된 인용문입니다." },
        sources,
      ),
    ).rejects.toThrow("근거");
    const result = await assessExamQuestion(item, question, sources);
    expect(result.located[0].page).toBe(6);
    expect(result.located[0].id).toBe(materialId);
  });
  it("publishes neither a missing source nor a wrong-skill definition quiz", async () => {
    const profile = { ...emptyExamProfile(), totalPoints: 3, items: [item] };
    await expect(
      buildExamPractice({
        ownerId: "test",
        courseId: "test",
        profile: { ...profile, items: [{ ...item, materialIds: [] }] },
        materials: sources,
        allowPartial: false,
      }),
    ).rejects.toThrow("자료가 없는");
    generate.mockResolvedValueOnce({
      text: JSON.stringify({
        matchesSkill: false,
        matchesFormat: true,
        sourceSufficient: true,
        answerComplete: true,
        reason: "주제문을 실제로 쓰는 대신 정의를 질문함",
        studyFocus: ["주제문을 직접 작성해보세요."],
        answerChecks: ["정의만 외우지 않았는지 확인하세요."],
      }),
      usage,
      modelId: "claude-haiku-4-5",
    });
    await expect(
      buildExamPractice({
        ownerId: "test",
        courseId: "test",
        profile,
        materials: sources,
        allowPartial: true,
      }),
    ).rejects.toThrow("요구사항 검수 미통과");
    expect(writes).toHaveLength(1); // Rejected verdict is billed; no final quiz is inserted.
  });
  it("preserves requested ordinal and points, attaches study guidance and never silently fills gaps", async () => {
    const built = await buildExamPractice({
      ownerId: "test",
      courseId: "test",
      profile: {
        ...emptyExamProfile(),
        totalPoints: 7,
        items: [item, { ...item, number: 8, points: 4, label: "AI 표기", materialIds: [] }],
      },
      materials: sources,
      allowPartial: true,
    });
    expect(built.questions.map((q) => q.id)).toEqual([2]);
    expect(built.questions[0].exam.points).toBe(3);
    expect(built.questions[0].exam.focus).toHaveLength(1);
    expect(built.report).toMatchObject({
      totalPoints: 7,
      generatedPoints: 3,
      missing: [{ number: 8, points: 4 }],
    });
    expect(draft.mock.calls[0][0]).toMatchObject({
      draftOnly: true,
      requestedCount: 1,
      kinds: ["essay"],
    });
  });
  it("rejects an incomplete answer and selects a fully verified spare for the same slot", async () => {
    const response = await generate();
    generate.mockResolvedValueOnce({
      ...response,
      text: JSON.stringify({
        ...JSON.parse(response.text),
        answerComplete: false,
        reason: "요구한 두 전제 중 하나만 답함",
      }),
    });
    draft.mockResolvedValueOnce({
      ok: true,
      quiz: { questions: [question] },
      draftCandidates: [question, { ...question, id: 2 }],
      usage,
      costUsd: 0.01,
      modelId: "claude-haiku-4-5",
    });
    const built = await buildExamPractice({
      ownerId: "test",
      courseId: "test",
      profile: { ...emptyExamProfile(), totalPoints: 3, items: [item] },
      materials: sources,
      allowPartial: false,
    });
    expect(built.questions).toHaveLength(1);
    expect(writes).toHaveLength(2);
    expect(writes[0]).toMatchObject({ status: "rejected" });
    expect(writes[1]).toMatchObject({ status: "ok" });
  });
});
