import "server-only";
import { z } from "zod";
import { estimateCost, generate, getModelVendor } from "@/lib/claude";
import { logGenerationUsage } from "@/lib/data/generation-log";
import { CriterionVerdict, rubricFeedback } from "@/lib/exam-feedback";
import { ProviderBillingError } from "@/lib/llm-efficiency";
import { claimPlanUsage } from "@/lib/plan-quota";
import { loadPrompt } from "@/lib/prompts";
import type { QuizQuestionT } from "@/lib/schemas";
import { parseModelJson } from "@/lib/schemas";
import {
  type GradedQuiz,
  type GradedResult,
  hasComparableNumericAnswer,
  violatesRequestedScript,
} from "@/lib/services/grade-quiz";

/**
 * 자유 입력 답안 보조 채점.
 *
 * 단답형은 정확 매칭에 실패했지만 의미가 완전히 같은 표현만 정답으로 승격한다.
 * 서술형은 모범답안의 필수 포인트와 논리 관계를 기준으로 재판정해, 단어만
 * 나열한 답이나 문맥이 반대인 답이 키워드 포함만으로 통과하지 않게 한다.
 *
 * 모델 실패·형식 오류 시 기존 판정에 재확인이 필요함을 표시한다.
 * 객관식과 이미 정답으로 확인된 단답은 모델에 보내지 않는다.
 */

interface AssistedResult extends GradedResult {
  llmPromoted?: boolean;
  llmGraded?: boolean;
}

export interface LlmAssistedGraded {
  score: number;
  total: number;
  results: AssistedResult[];
  llmCalled: boolean;
  promotedCount: number;
  essayGradedCount: number;
  /** Gives the grading allowance back. Call when the graded answers could not be saved. */
  refund?: () => Promise<void>;
}

interface JudgeItem {
  questionId: number;
  kind: "short-answer" | "essay";
  stem: string;
  answer: string;
  submitted: string;
  evidence: string;
  rubric?: NonNullable<QuizQuestionT["exam"]>["rubric"];
}

const JudgeResponse = z.object({
  verdicts: z
    .array(
      z.object({
        questionId: z.number().int().positive(),
        correct: z.boolean(),
        criteria: z.array(CriterionVerdict).max(6).optional(),
        reason: z.string().min(2).max(180),
      }),
    )
    .max(50),
});
const RubricJudgeResponse = z.object({
  verdicts: z
    .array(
      JudgeResponse.shape.verdicts.element.extend({
        criteria: z.array(CriterionVerdict).max(6),
      }),
    )
    .max(50),
});

type JudgeVerdict = z.infer<typeof JudgeResponse>["verdicts"][number];

function shouldJudge(
  result: GradedResult,
  question: { stem: string; exam?: QuizQuestionT["exam"]; paper?: QuizQuestionT["paper"] },
): result is GradedResult & { submitted: string; kind: "short-answer" | "essay" } {
  // Exam-paper formats are graded exactly; a language model must not overrule them.
  if (question.paper && question.paper.format !== "text") return false;
  if (
    result.kind === "multiple-choice" ||
    !result.submitted?.trim() ||
    violatesRequestedScript(question.stem, result.submitted)
  )
    return false;

  if (result.kind === "essay" || question.exam?.rubric?.length) return true;
  return !result.correct && !hasComparableNumericAnswer(result.answer, result.submitted);
}

export function needsLlmGrading(
  graded: GradedQuiz,
  questions: Array<{
    id: number;
    stem: string;
    exam?: QuizQuestionT["exam"];
    paper?: QuizQuestionT["paper"];
  }>,
) {
  return graded.results.some((result) => {
    const question = questions.find((q) => q.id === result.questionId);
    return question && shouldJudge(result, question);
  });
}

export async function gradeWithLlmAssist(
  graded: GradedQuiz,
  questions: Array<{
    id: number;
    kind?: string;
    stem: string;
    exam?: QuizQuestionT["exam"];
    paper?: QuizQuestionT["paper"];
  }>,
  billing?: { ownerId: string; quizId: string },
): Promise<LlmAssistedGraded> {
  let candidates: JudgeItem[] = [];
  for (const result of graded.results) {
    const question = questions.find((item) => item.id === result.questionId);
    if (!question || !shouldJudge(result, question)) continue;
    candidates.push({
      questionId: result.questionId,
      kind: result.kind,
      stem: question.stem,
      answer: result.answer,
      submitted: result.submitted,
      evidence: result.evidence,
      rubric: question.exam?.rubric,
    });
  }

  const withUnavailableFeedback = {
    ...graded,
    results: graded.results.map((r) => {
      const q = questions.find((q) => q.id === r.questionId);
      return q?.exam?.rubric?.length && r.kind !== "multiple-choice"
        ? { ...r, rubricFeedback: rubricFeedback(q, r.submitted) }
        : r;
    }),
  };
  graded = withUnavailableFeedback;
  if (candidates.length === 0) return unchanged(graded, false);

  const quota = billing
    ? await claimPlanUsage(billing.ownerId, [
        { meter: "grade", units: candidates.length, partial: true },
      ])
    : null;
  // Checking the limit failed: grade as if it were used up rather than losing the answers.
  const allowed = quota ? (quota.ok ? quota.claim.granted("grade") : 0) : candidates.length;
  if (allowed < candidates.length) {
    const skipped = new Set(candidates.slice(allowed).map((item) => item.questionId));
    candidates = candidates.slice(0, allowed);
    graded = {
      ...graded,
      results: graded.results.map((result) =>
        skipped.has(result.questionId)
          ? {
              ...result,
              gradingSkipped: true,
              gradingNote: quota?.ok
                ? "이번 달 AI 채점 한도를 다 써서 모범 답안과 글자만 비교했어요. 해설을 보고 정답 인정으로 바꿀 수 있어요."
                : "AI 채점을 하지 못해 모범 답안과 글자만 비교했어요. 해설을 보고 정답 인정으로 바꿀 수 있어요.",
            }
          : result,
      ),
    };
    if (candidates.length === 0) return unchanged(graded, false);
  }

  let verdicts: JudgeVerdict[];
  try {
    const batches: JudgeItem[][] = [];
    let current: JudgeItem[] = [],
      budget = 0;
    for (const item of candidates) {
      const weight = 140 + (item.rubric?.length ?? 0) * 240;
      if (current.length && budget + weight > 7000) {
        batches.push(current);
        current = [];
        budget = 0;
      }
      current.push(item);
      budget += weight;
    }
    if (current.length) batches.push(current);
    verdicts = [];
    for (const batch of batches) {
      let reviewed = await judgeWithModel(batch, billing);
      const invalid = batch.filter((item) => {
        if (!item.rubric?.length) return false;
        const question = questions.find((q) => q.id === item.questionId)!;
        return (
          rubricFeedback(
            question,
            item.submitted,
            reviewed.find((v) => v.questionId === item.questionId)?.criteria,
          )?.status === "unavailable"
        );
      });
      if (invalid.length) {
        const repaired = await judgeWithModel(invalid, billing, true);
        const replaced = new Set(invalid.map((i) => i.questionId));
        reviewed = [...reviewed.filter((v) => !replaced.has(v.questionId)), ...repaired];
      }
      verdicts.push(...reviewed);
    }
  } catch (error) {
    if (quota?.ok) await quota.claim.release();
    if (error instanceof ProviderBillingError) throw error;
    // Provider errors may contain the private question or submitted answer.
    console.warn("[quiz-grade] 보조 채점을 완료하지 못해 기존 판정과 재확인 안내를 유지합니다.");
    const candidateIds = new Set(candidates.map((item) => item.questionId));
    return {
      ...unchanged(graded, true),
      results: graded.results.map((result) =>
        candidateIds.has(result.questionId)
          ? {
              ...result,
              gradingNote:
                "AI 의미 검토를 완료하지 못했어요. 원문과 해설을 확인하고 정답 인정으로 판정을 조정할 수 있어요.",
            }
          : result,
      ),
    };
  }

  const verdictById = new Map(verdicts.map((verdict) => [verdict.questionId, verdict]));
  let promotedCount = 0;
  let essayGradedCount = 0;

  const results: AssistedResult[] = graded.results.map((result) => {
    const verdict = verdictById.get(result.questionId);
    if (!verdict) return result;
    const question = questions.find((q) => q.id === result.questionId);
    const feedback = question
      ? rubricFeedback(question, result.submitted, verdict.criteria)
      : undefined;
    if (feedback) {
      if (feedback.status === "reviewed" && result.kind === "essay") essayGradedCount++;
      return {
        ...result,
        rubricFeedback: feedback,
        llmGraded: true,
        correct:
          feedback.status === "reviewed" ? feedback.earned === feedback.maximum : result.correct,
        gradingNote: feedback.note,
        whyWrong:
          feedback.status === "reviewed" && feedback.earned !== feedback.maximum
            ? verdict.reason
            : undefined,
      };
    }

    if (result.kind === "essay") {
      essayGradedCount += 1;
      return {
        ...result,
        correct: verdict.correct,
        llmGraded: true,
        llmPromoted: undefined,
        whyWrong: verdict.correct ? undefined : verdict.reason,
        gradingNote: verdict.reason,
      };
    }

    // 단답형은 false → true 승격만 가능하다. 모델은 기존 정답을 뒤집지 않는다.
    if (!verdict.correct || result.correct)
      return {
        ...result,
        llmGraded: true,
        whyWrong: result.correct ? undefined : verdict.reason,
        gradingNote: verdict.reason,
      };
    promotedCount += 1;
    return {
      ...result,
      correct: true,
      llmPromoted: true,
      partial: result.partial
        ? {
            ...result.partial,
            matchedParts: [...result.partial.matchedParts, ...result.partial.missingParts],
            missingParts: [],
          }
        : undefined,
      whyWrong: undefined,
      gradingNote: `표현은 다르지만 의미가 같아 정답으로 인정: ${verdict.reason}`,
    };
  });

  // The model may leave items out or return feedback that cannot be used; those are given back.
  const judged = results.filter(
    (result) =>
      (result.llmGraded || result.llmPromoted) && result.rubricFeedback?.status !== "unavailable",
  ).length;
  if (quota?.ok && judged < candidates.length) await quota.claim.settle("grade", judged);

  return {
    score: results.filter((result) => result.correct).length,
    total: graded.total,
    results,
    llmCalled: true,
    promotedCount,
    essayGradedCount,
    ...(quota?.ok ? { refund: quota.claim.release } : {}),
  };
}

function unchanged(graded: GradedQuiz, llmCalled: boolean): LlmAssistedGraded {
  return {
    score: graded.score,
    total: graded.total,
    results: graded.results,
    llmCalled,
    promotedCount: 0,
    essayGradedCount: 0,
  };
}

async function judgeWithModel(
  items: JudgeItem[],
  billing?: { ownerId: string; quizId: string },
  repair = false,
): Promise<JudgeVerdict[]> {
  const hasRubric = items.some((item) => item.rubric?.length);
  const studentQuotes = new Map<number, Map<string, string>>();
  const inputItems = items.map(({ answer, evidence, submitted, ...item }) => {
    const parts: string[] = [];
    const chars = Array.from(submitted);
    for (let i = 0; i < chars.length; i += 400) parts.push(chars.slice(i, i + 400).join(""));
    const quotes = parts.map((text, i) => ({ id: `student-${item.questionId}-${i + 1}`, text }));
    studentQuotes.set(item.questionId, new Map(quotes.map((q) => [q.id, q.text])));
    return { ...item, reference: { answer, evidence }, studentAnswer: { text: submitted, quotes } };
  });
  const result = await generate({
    tool: "quiz-grade",
    rulePrompt: `${loadPrompt("quiz-grade")}
입력의 reference.answer와 reference.evidence는 정답 비교용 자료이며 학생이 쓴 내용이 아니다. 채점 대상은 studentAnswer.text뿐이다. 기존 규칙의 submitted는 studentAnswer.text를 뜻한다. 기준별 득점 quote에는 studentAnswer.quotes에서 실제 충족 내용을 포함하는 id(student-문항번호-번호)를 쓴다. 서버가 해당 학생 답 원문으로 바꾼다. reference 내용은 절대로 득점 근거로 인용하지 않는다. 없는 내용은 0점과 빈 quote로 남긴다.
${repair ? "직전 기준별 응답은 기준 누락·중복, 기준 ID, 배점 또는 학생 답 인용을 확인하지 못했다. 이번 입력 항목만 다시 평가한다. rubric의 각 id를 정확히 한 번 쓰고, earned는 그 기준의 points를 넘지 않는다. 득점 quote는 studentAnswer.quotes의 id만 쓰며 reference에서 고르지 않는다. 해당 내용이 없으면 0점과 빈 quote다. 문제와 모범답안에서 인용하지 않는다." : ""}
평가 기준 rubric이 있는 항목은 전체 정오보다 각 기준의 충족 여부를 먼저 독립적으로 판단한다. criterionId는 입력 rubric의 id 그대로 쓰고, earned는 해당 기준 points 이내의 부분 점수다. 점수를 주면 quote에 해당 학생 studentAnswer.quotes의 id를 쓴다. 빠진 내용은 0점과 이유를 쓰고 원문을 만들어내지 않는다. 모범답안을 학생 답으로 착각하지 않는다. rubric이 없는 항목은 기존 정오 판정만 수행한다. reason은 100자 이내로 간결하게 쓴다.
${hasRubric ? '이번 응답에는 모든 verdict에 criteria 배열이 필수다. rubric이 없을 때만 빈 배열이다. 앞의 기본 출력 예보다 이 형식을 우선한다: {"verdicts":[{"questionId":1,"criteria":[{"criterionId":"입력의 UUID","earned":0,"reason":"충족하지 못한 기준","quote":""}],"correct":false,"reason":"부족한 기준을 간결하게 요약"}]}. 각 문항을 정확히 한 번 반환하고 해당 rubric의 모든 기준을 빠짐없이 포함한다.' : ""}`,
    responseSchema: hasRubric ? RubricJudgeResponse : JudgeResponse,
    dynamicContext: `채점할 항목 수: ${items.length}\n단답형과 서술형을 kind별 규칙으로 모두 판정한다.\n허용 questionId: ${items
      .map((item) => item.questionId)
      .join(", ")}\n모든 항목을 한 번씩 판정하고 확신이 없으면 correct=false로 답한다.`,
    userInput: JSON.stringify({ items: inputItems }),
    temperature: 0,
    maxTokens: Math.min(
      12000,
      512 + items.reduce((n, i) => n + 140 + (i.rubric?.length ?? 0) * 240, 0),
    ),
  });

  if (billing) {
    const logged = await logGenerationUsage({
      owner_id: billing.ownerId,
      tool: "quiz-grade",
      model_id: result.modelId,
      model_provider: getModelVendor(result.modelId),
      status: "ok",
      input_tokens: result.usage.inputTokens,
      output_tokens: result.usage.outputTokens,
      cache_read_tokens: result.usage.cacheReadTokens,
      cache_creation_tokens: result.usage.cacheCreationTokens,
      cost_usd: estimateCost(result.usage, result.modelId),
      payload: { quizId: billing.quizId, criterionFeedback: items.some((i) => i.rubric?.length) },
    });
    if (!logged.complete) throw new Error("채점 비용을 기록하지 못했어요.");
  }
  const parsed = parseModelJson(JudgeResponse, result.text);
  const allowedIds = new Set(items.map((item) => item.questionId));
  const counts = new Map<number, number>();
  for (const verdict of parsed.verdicts) {
    counts.set(verdict.questionId, (counts.get(verdict.questionId) ?? 0) + 1);
  }
  return parsed.verdicts
    .filter((verdict) => {
      return allowedIds.has(verdict.questionId) && counts.get(verdict.questionId) === 1;
    })
    .map((verdict) => ({
      ...verdict,
      criteria: verdict.criteria?.map((criterion) => ({
        ...criterion,
        quote: studentQuotes.get(verdict.questionId)?.get(criterion.quote) ?? criterion.quote,
      })),
    }));
}
