import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GradedQuiz, GradedResult } from "./grade-quiz";

const { generateMock, claimMock, releaseMock, settleMock } = vi.hoisted(() => ({
  generateMock: vi.fn(),
  claimMock: vi.fn(),
  releaseMock: vi.fn(),
  settleMock: vi.fn(),
}));

vi.mock("@/lib/plan-quota", () => ({ claimPlanUsage: claimMock }));
vi.mock("@/lib/data/generation-log", () => ({
  logGenerationUsage: async () => ({ id: "g", complete: true }),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/claude", async (original) => ({
  ...(await original<typeof import("@/lib/claude")>()),
  generate: generateMock,
}));

import { gradeWithLlmAssist, needsLlmGrading } from "./grade-quiz-llm";

function result(overrides: Partial<GradedResult> = {}): GradedResult {
  return {
    questionId: 1,
    kind: "short-answer",
    correct: false,
    answer: "정규화",
    submitted: "normalization",
    explanation: "자료에서 정규화의 의미를 설명하고 있습니다.",
    evidence: "정규화는 중복을 줄이고 데이터 이상 현상을 방지하는 과정이다.",
    evidencePage: 2,
    whyWrong: "표기가 달라요.",
    ...overrides,
  };
}

function graded(item: GradedResult): GradedQuiz {
  return { score: item.correct ? 1 : 0, total: 1, results: [item] };
}

describe("AI grading allowance", () => {
  const billing = { ownerId: "owner", quizId: "quiz" };
  const two = {
    score: 0,
    total: 2,
    results: [result({ kind: "essay" }), result({ questionId: 2, kind: "essay" })],
  };
  const questions = [1, 2].map((id) => ({ id, kind: "essay", stem: "정규화를 설명하세요." }));
  const left = (units: number) =>
    claimMock.mockResolvedValue({
      ok: true,
      claim: { granted: () => units, release: releaseMock, settle: settleMock },
    });
  beforeEach(() => {
    vi.clearAllMocks();
    generateMock.mockReset();
  });

  it("grades what is left and marks the rest as not judged", async () => {
    left(1);
    generateMock.mockResolvedValue({
      text: JSON.stringify({ verdicts: [{ questionId: 1, correct: true, reason: "맞아요." }] }),
      modelId: "gemini-3-flash",
      usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheCreationTokens: 0 },
    });
    const output = await gradeWithLlmAssist(two, questions, billing);
    expect(claimMock.mock.calls[0]?.[1]).toEqual([{ meter: "grade", units: 2, partial: true }]);
    expect(output.results[0]).toMatchObject({ correct: true, llmGraded: true });
    expect(output.results[1]).toMatchObject({ gradingSkipped: true });
    expect(output.results[1]?.gradingNote).toContain("한도");
  });

  it("does not call the model when nothing is left", async () => {
    left(0);
    const output = await gradeWithLlmAssist(two, questions, billing);
    expect(generateMock).not.toHaveBeenCalled();
    expect(output.results.every((item) => item.gradingSkipped)).toBe(true);
  });

  it("gives back the items the model left out", async () => {
    left(2);
    generateMock.mockResolvedValue({
      text: JSON.stringify({ verdicts: [{ questionId: 1, correct: true, reason: "맞아요." }] }),
      modelId: "gemini-3-flash",
      usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheCreationTokens: 0 },
    });
    await gradeWithLlmAssist(two, questions, billing);
    expect(settleMock).toHaveBeenCalledWith("grade", 1);
  });

  it("counts a short answer the model accepted, and hands the caller a refund", async () => {
    left(1);
    generateMock.mockResolvedValue({
      text: JSON.stringify({ verdicts: [{ questionId: 1, correct: true, reason: "맞아요." }] }),
      modelId: "gemini-3-flash",
      usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheCreationTokens: 0 },
    });
    const output = await gradeWithLlmAssist(
      graded(result()),
      [{ id: 1, kind: "short-answer", stem: "중복을 줄이는 과정은?" }],
      billing,
    );
    expect(output.results[0]).toMatchObject({ llmPromoted: true });
    expect(settleMock).not.toHaveBeenCalled();
    await output.refund?.();
    expect(releaseMock).toHaveBeenCalledOnce();
  });

  it("gives the allowance back when grading fails", async () => {
    left(2);
    generateMock.mockRejectedValue(new Error("down"));
    await gradeWithLlmAssist(two, questions, billing);
    expect(releaseMock).toHaveBeenCalledOnce();
  });
});

describe("gradeWithLlmAssist", () => {
  beforeEach(() => {
    generateMock.mockReset();
  });

  it("does not spend a model call or change the mark for a comparable signed number", async () => {
    const input = graded(result({ answer: "-2", submitted: "2" }));
    const questions = [{ id: 1, stem: "그래프에서 값을 숫자로 쓰세요." }];
    expect(needsLlmGrading(input, questions)).toBe(false);
    expect(await gradeWithLlmAssist(input, questions)).toMatchObject({
      score: 0,
      llmCalled: false,
    });
    expect(generateMock).not.toHaveBeenCalled();
  });

  it("의미가 같은 단답형 표현만 정답으로 승격한다", async () => {
    generateMock.mockResolvedValue({
      text: JSON.stringify({
        verdicts: [{ questionId: 1, correct: true, reason: "같은 개념의 통용 영문 표현이에요." }],
      }),
    });

    const output = await gradeWithLlmAssist(graded(result()), [
      { id: 1, kind: "short-answer", stem: "데이터를 일관된 형태로 만드는 과정은?" },
    ]);

    expect(output.score).toBe(1);
    expect(output.promotedCount).toBe(1);
    expect(output.results[0]).toMatchObject({ correct: true, llmPromoted: true });
    expect(output.results[0].whyWrong).toBeUndefined();
  });

  it("서술형은 키워드 포함 여부가 아니라 모범답안 논리로 양방향 재판정한다", async () => {
    generateMock.mockResolvedValue({
      text: JSON.stringify({
        verdicts: [
          {
            questionId: 1,
            correct: false,
            reason: "핵심 용어만 나열했고 세 조건의 관계를 설명하지 않았어요.",
          },
        ],
      }),
    });
    const essay = result({
      kind: "essay",
      correct: true,
      answer: "상호 배제, 진행, 한정 대기가 함께 보장되어야 한다.",
      submitted: "상호 배제 진행 한정 대기",
      gradingNote: "핵심 포인트 3개를 챙겼어요.",
    });

    const output = await gradeWithLlmAssist(graded(essay), [
      { id: 1, kind: "essay", stem: "임계 구역 해결 조건을 관계와 함께 설명하세요." },
    ]);

    expect(output.score).toBe(0);
    expect(output.essayGradedCount).toBe(1);
    expect(output.results[0]).toMatchObject({ correct: false, llmGraded: true });
    expect(output.results[0].whyWrong).toContain("관계");
  });

  it("모델 응답이 깨지면 점수를 유지하며 재확인 안내를 표시한다", async () => {
    generateMock.mockResolvedValue({ text: "JSON이 아닌 응답" });
    const input = graded(result());
    const output = await gradeWithLlmAssist(input, [
      { id: 1, kind: "short-answer", stem: "정규화란 무엇인가요?" },
    ]);

    expect(output.score).toBe(0);
    expect(output.results[0]).toMatchObject(input.results[0]);
    expect(output.results[0].gradingNote).toContain("의미 검토를 완료하지 못했어요");
    expect(output.llmCalled).toBe(true);
  });

  it("복수 필수답은 의미를 검토하되 부족한 답을 인정하지 않는다", async () => {
    generateMock.mockResolvedValue({
      text: JSON.stringify({
        verdicts: [{ questionId: 1, correct: false, reason: "진행 조건이 빠져 있어요." }],
      }),
    });
    const multi = result({
      answer: "상호 배제 & 진행",
      submitted: "상호 배제",
      partial: { matchedParts: ["상호 배제"], missingParts: ["진행"], requiredCount: 2 },
    });
    const output = await gradeWithLlmAssist(graded(multi), [
      { id: 1, kind: "short-answer", stem: "두 조건을 모두 쓰세요." },
    ]);

    expect(generateMock).toHaveBeenCalledOnce();
    expect(output.llmCalled).toBe(true);
    expect(output.results[0].correct).toBe(false);
  });

  it("returns criterion-level partial credit without accepting a missing example as fully correct", async () => {
    const id = "00000000-0000-4000-8000-000000000001",
      second = "00000000-0000-4000-8000-000000000002";
    generateMock.mockResolvedValue({
      text: JSON.stringify({
        verdicts: [
          {
            questionId: 1,
            correct: true,
            reason: "이유는 설명했지만 사례가 없음",
            criteria: [
              { criterionId: id, earned: 3, reason: "이유 설명", quote: "student-1-1" },
              { criterionId: second, earned: 0, reason: "예시 없음", quote: "" },
            ],
          },
        ],
      }),
    });
    const input = result({
      kind: "essay",
      correct: true,
      submitted: "근거를 검토한다",
      examPoints: 5,
    });
    const q = {
      id: 1,
      kind: "essay",
      stem: "중요한 이유와 사례를 한 문단으로 쓰시오.",
      exam: {
        number: 1,
        points: 5,
        label: "이유와 사례",
        answerFormat: "한 문단",
        sources: [],
        focus: ["이유"],
        checks: ["사례"],
        rubricOrigin: "teacher" as const,
        rubric: [
          { id, label: "이유 설명", points: 3 },
          { id: second, label: "구체 사례", points: 2 },
        ],
      },
    };
    const output = await gradeWithLlmAssist(graded(input), [q]);
    expect(output.results[0]).toMatchObject({
      correct: false,
      examPoints: 5,
      rubricFeedback: { status: "reviewed", earned: 3, maximum: 5 },
    });
    const sent = JSON.parse(generateMock.mock.calls[0][0].userInput).items[0];
    expect(sent).toMatchObject({
      studentAnswer: {
        text: "근거를 검토한다",
        quotes: [{ id: "student-1-1", text: "근거를 검토한다" }],
      },
      reference: { answer: input.answer },
    });
    expect(output.results[0].rubricFeedback?.criteria[0].quote).toBe("근거를 검토한다");
  });
  it.each([true, false])(
    "rechecks ungrounded criterion quotes only once (repair succeeds=%s)",
    async (succeeds) => {
      const criterionId = "00000000-0000-4000-8000-000000000001";
      const q = {
        id: 1,
        kind: "essay",
        stem: "근거와 사례를 설명하세요.",
        exam: {
          number: 1,
          points: 3,
          label: "근거",
          answerFormat: "한 문단",
          sources: [],
          focus: [],
          checks: [],
          rubricOrigin: "teacher" as const,
          rubric: [{ id: criterionId, label: "근거 설명", points: 3 }],
        },
      };
      const invalid = {
        text: JSON.stringify({
          verdicts: [
            {
              questionId: 1,
              correct: true,
              reason: "근거 설명",
              criteria: [
                { criterionId, earned: 2, reason: "부분 충족", quote: "학생이 쓰지 않은 표현" },
              ],
            },
          ],
        }),
      };
      const valid = {
        text: JSON.stringify({
          verdicts: [
            {
              questionId: 1,
              correct: false,
              reason: "사례가 부족해요",
              criteria: [{ criterionId, earned: 2, reason: "부분 충족", quote: "근거를 검토한다" }],
            },
          ],
        }),
      };
      generateMock.mockResolvedValueOnce(invalid).mockResolvedValueOnce(succeeds ? valid : invalid);
      const output = await gradeWithLlmAssist(
        graded(result({ kind: "essay", submitted: "근거를 검토한다", examPoints: 3 })),
        [q],
      );
      expect(generateMock).toHaveBeenCalledTimes(2);
      expect(generateMock.mock.calls[1][0].rulePrompt).toContain("직전 기준별 응답");
      expect(output.results[0].rubricFeedback).toMatchObject(
        succeeds
          ? { status: "reviewed", earned: 2, maximum: 3 }
          : { status: "unavailable", earned: null, maximum: 3 },
      );
      expect(output.results[0].correct).toBe(false);
    },
  );

  it("retains unavailable criterion feedback when the judge call fails", async () => {
    generateMock.mockRejectedValue(new Error("provider unavailable"));
    const q = {
      id: 1,
      kind: "essay",
      stem: "근거를 설명하는 답안을 쓰시오.",
      exam: {
        number: 1,
        points: 3,
        label: "근거 설명",
        answerFormat: "한 문단",
        sources: [],
        focus: ["근거"],
        checks: ["설명"],
        rubricOrigin: "practice" as const,
        rubric: [{ id: "00000000-0000-4000-8000-000000000001", label: "근거 설명", points: 3 }],
      },
    };
    const output = await gradeWithLlmAssist(
      graded(result({ kind: "essay", submitted: "나의 설명", examPoints: 3 })),
      [q],
    );
    expect(output.results[0].rubricFeedback).toMatchObject({
      status: "unavailable",
      earned: null,
      maximum: 3,
    });
  });

  it("허용하지 않은 문제 번호와 중복 verdict를 무시한다", async () => {
    generateMock.mockResolvedValue({
      text: JSON.stringify({
        verdicts: [
          { questionId: 999, correct: true, reason: "허용되지 않은 번호예요." },
          { questionId: 1, correct: true, reason: "먼저 온 정답 판정이에요." },
          { questionId: 1, correct: false, reason: "중복 판정은 모두 보류해요." },
        ],
      }),
    });
    const output = await gradeWithLlmAssist(graded(result()), [
      { id: 1, kind: "short-answer", stem: "정규화란 무엇인가요?" },
    ]);

    expect(output.score).toBe(0);
    expect(output.promotedCount).toBe(0);
  });
});
