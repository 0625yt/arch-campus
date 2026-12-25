import "server-only";
import { z } from "zod";
import { generate } from "@/lib/claude";
import { ProviderBillingError } from "@/lib/llm-efficiency";
import { sanitizePromptField } from "@/lib/prompt-safety";
import { loadPrompt } from "@/lib/prompts";
import { normalizeQuizPassage } from "@/lib/quiz-passage";
import { readQuizVisual } from "@/lib/quiz-visual";
import { parseModelJson, type QuizQuestionT } from "@/lib/schemas";
import { createSourceLocator } from "@/lib/source-grounding";

interface VerifyUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
}

export interface QuizVerificationResult {
  kept: QuizQuestionT[];
  dropped: Array<{ questionId: number; reason: string; evidence: string }>;
  technicalFailure: boolean;
  modelId: string | null;
  usage: VerifyUsage;
}

const BATCH_SIZE = 20;
export const QuizVerdicts = z.object({
  verdicts: z
    .array(
      z.object({
        questionId: z.number().int().positive(),
        // Reason first: structured output keeps key order, so the model explains before judging.
        reason: z.string().min(2).max(180),
        citationSupported: z.boolean(),
        correctChoiceKeys: z.array(z.enum(["A", "B", "C", "D"])).max(4),
        answerSupported: z.boolean(),
        explanationSupported: z.boolean(),
        valid: z.boolean(),
      }),
    )
    .max(BATCH_SIZE),
});

export async function verifyQuizQuestions(opts: {
  questions: QuizQuestionT[];
  sourceText: string;
  scope?: string;
}): Promise<QuizVerificationResult> {
  if (opts.questions.length === 0) return emptyResult();
  if (new Set(opts.questions.map((q) => q.id)).size !== opts.questions.length) {
    return {
      ...emptyResult(),
      technicalFailure: true,
      dropped: opts.questions.map((q) => drop(q, "검수 입력의 문항 번호가 중복됨")),
    };
  }
  const { grounded, dropped: missingSource } = groundQuizQuestions(opts.questions, opts.sourceText);
  const batches: Array<typeof grounded> = [];
  for (let i = 0; i < grounded.length; i += BATCH_SIZE)
    batches.push(grounded.slice(i, i + BATCH_SIZE));
  const results = await Promise.all(batches.map((batch) => verifyBatch(batch, opts.scope)));
  return {
    kept: results.flatMap((r) => r.kept),
    dropped: [...missingSource, ...results.flatMap((r) => r.dropped)],
    technicalFailure: results.some((r) => r.technicalFailure),
    modelId: results.find((r) => r.modelId)?.modelId ?? null,
    usage: results.reduce(
      (total, r) => ({
        inputTokens: total.inputTokens + r.usage.inputTokens,
        outputTokens: total.outputTokens + r.usage.outputTokens,
        cacheReadTokens: total.cacheReadTokens + r.usage.cacheReadTokens,
        cacheCreationTokens: total.cacheCreationTokens + r.usage.cacheCreationTokens,
      }),
      zeroUsage(),
    ),
  };
}

export interface GroundedQuizQuestion {
  question: QuizQuestionT;
  sourceContext: string;
}

export const QUIZ_VERIFY_BATCH = BATCH_SIZE;

/** Finds each question's citation in the source; a question without one never reaches the verifier. */
export function groundQuizQuestions(
  questions: QuizQuestionT[],
  sourceText: string,
): { grounded: GroundedQuizQuestion[]; dropped: QuizVerificationResult["dropped"] } {
  const locate = createSourceLocator(sourceText);
  const locateExact = questions.some((q) => q.visual)
    ? createSourceLocator(normalizeQuizPassage(sourceText), "exact")
    : null;
  const grounded: GroundedQuizQuestion[] = [];
  const missingSource: QuizVerificationResult["dropped"] = [];
  for (const q of questions) {
    if (q.visual === "network" && (!q.passage || !readQuizVisual(q.passage, q.visual))) {
      missingSource.push(drop(q, "가상 그래프의 간선 형식을 확인하지 못함"));
      continue;
    }
    const radius = q.kind === "essay" ? 4000 : 500;
    const source =
      q.visual && locateExact
        ? locateExact(normalizeQuizPassage(q.evidence).trim(), 10, radius)
        : locate(q.evidence ?? "", 8, radius);
    if (!source) missingSource.push(drop(q, "인용의 실제 자료 위치를 확인하지 못함"));
    else
      grounded.push({
        question: { ...q, evidencePage: source.page },
        sourceContext: source.context,
      });
  }
  return { grounded, dropped: missingSource };
}

export function quizVerifyItems(batch: GroundedQuizQuestion[]) {
  return batch.map(({ question: q, sourceContext }) => ({
    questionId: q.id,
    kind: q.kind ?? "multiple-choice",
    difficulty: q.difficulty,
    sourceContext,
    evidence: q.evidence,
    stem: q.stem,
    passage: q.visual === "network" ? null : (q.passage ?? null),
    hypotheticalScenario: q.visual === "network" ? q.passage : undefined,
    visual: q.visual ?? null,
    choices: q.choices ?? null,
    answer: q.answer,
    explanation: q.explanation,
  }));
}

export function quizVerifyContext(batch: GroundedQuizQuestion[], scope?: string): string {
  return `허용 questionId: ${batch.map(({ question }) => question.id).join(", ")}\n각 문항을 한 번씩 판정한다.${scope?.trim() ? `\n범위 데이터: <user_scope>${sanitizePromptField(scope, 200)}</user_scope>` : ""}`;
}

/** Applies a verifier answer. Throws when the answer is not the expected JSON. */
export function applyQuizVerdicts(
  batch: GroundedQuizQuestion[],
  text: string,
): Pick<QuizVerificationResult, "kept" | "dropped"> {
  const parsed = parseModelJson(QuizVerdicts, text);
  const allowedIds = new Set(batch.map(({ question: q }) => q.id));
  const byId = new Map<number, z.infer<typeof QuizVerdicts>["verdicts"][number]>();
  const duplicateIds = new Set<number>();
  for (const verdict of parsed.verdicts) {
    if (!allowedIds.has(verdict.questionId)) continue;
    if (byId.has(verdict.questionId)) duplicateIds.add(verdict.questionId);
    else byId.set(verdict.questionId, verdict);
  }
  const kept: QuizQuestionT[] = [];
  const dropped: QuizVerificationResult["dropped"] = [];
  for (const { question: q } of batch) {
    const verdict = byId.get(q.id);
    const mcqMatches =
      (q.kind ?? "multiple-choice") !== "multiple-choice" ||
      (verdict?.correctChoiceKeys.length === 1 && verdict.correctChoiceKeys[0] === q.answer);
    if (duplicateIds.has(q.id))
      dropped.push(drop(q, "2차 품질 검수에 중복 판정이 있어 문항을 보류함"));
    else if (
      verdict?.valid &&
      verdict.citationSupported &&
      verdict.answerSupported &&
      verdict.explanationSupported &&
      mcqMatches
    )
      kept.push(q);
    else
      dropped.push(
        drop(
          q,
          !verdict
            ? "2차 품질 검수 응답에서 문항 판정이 누락됨"
            : !mcqMatches
              ? "검수자가 직접 판정한 유일한 정답과 생성 답안이 일치하지 않음"
              : verdict.reason,
        ),
      );
  }
  return { kept, dropped };
}

async function verifyBatch(
  batch: Array<{ question: QuizQuestionT; sourceContext: string }>,
  scope?: string,
): Promise<QuizVerificationResult> {
  let usage = zeroUsage();
  let modelId: string | null = null;
  try {
    const items = quizVerifyItems(batch);
    const generated = await generate({
      tool: "quiz-verify",
      rulePrompt: loadPrompt("quiz-verify"),
      responseSchema: QuizVerdicts,
      dynamicContext: quizVerifyContext(batch, scope),
      userInput: JSON.stringify({ items }),
      temperature: 0,
      maxTokens: 700 + items.length * 250,
    });
    usage = generated.usage ?? zeroUsage();
    modelId = generated.modelId ?? null;
    const { kept, dropped } = applyQuizVerdicts(batch, generated.text);
    return { kept, dropped, technicalFailure: false, modelId, usage };
  } catch (error) {
    if (error instanceof ProviderBillingError) throw error;
    // Never print the provider error/raw response: it may contain private source text.
    return {
      kept: [],
      dropped: batch.map(({ question }) =>
        drop(question, "2차 품질 검수를 완료하지 못해 문항을 저장하지 않음"),
      ),
      technicalFailure: true,
      modelId,
      usage,
    };
  }
}

function drop(question: QuizQuestionT, reason: string) {
  return { questionId: question.id, reason, evidence: question.stem.slice(0, 120) };
}
function zeroUsage(): VerifyUsage {
  return { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 };
}
function emptyResult(): QuizVerificationResult {
  return { kept: [], dropped: [], technicalFailure: false, modelId: null, usage: zeroUsage() };
}
