import "server-only";
import { z } from "zod";
import { estimateCost, type GenerateUsage, generate } from "@/lib/claude";
import { type LoopItem, linkTwin } from "@/lib/data/wrong-loop";
import { ProviderBillingError } from "@/lib/llm-efficiency";
import { claimPlanUsage } from "@/lib/plan-quota";
import { sanitizePromptField } from "@/lib/prompt-safety";
import { loadPrompt } from "@/lib/prompts";
import { QuizGenerationSchema } from "@/lib/quiz-generation-schema";
import { parseQuizModelJson, QuizQuestion, type QuizQuestionT } from "@/lib/schemas";
import { logGeneration, sumUsage } from "@/lib/services/quiz";
import { verifyQuizQuestions } from "@/lib/services/quiz-verifier";
import { createSourceLocator } from "@/lib/source-grounding";
import { getAdminSupabase } from "@/lib/supabase/admin";

/**
 * Similar new ("twin") questions for the loop's second step: same concept and answer form as
 * a question the student missed, other numbers, conditions or examples. Only the missed
 * question and the excerpt around its evidence go to the model, not the whole material.
 * Every twin passes the same source check as a normal quiz question, or it is not shipped.
 */
export const TWIN_BATCH = 8;
const EXCERPT_RADIUS = 1500;
const TWIN_WATERMARK = "이 자료는 학습 보조용이며, 직접 풀고 원문과 해설을 확인하세요.";

export type TwinResult =
  | { ok: true; made: number; skipped: number; quizIds: string[] }
  | { ok: false; status: number; error: string };

interface Original {
  item: LoopItem;
  question: QuizQuestionT;
  materialId: string | null;
  difficulty: QuizQuestionT["difficulty"];
}

const compactStem = (text: string) => text.replace(/[\s\p{P}\p{S}]/gu, "");

/** Twins keep the answer form, except exam-paper blanks, which come back as short answers. */
export function twinKind(original: QuizQuestionT): QuizQuestionT["kind"] {
  if (original.paper) return "short-answer";
  return original.kind ?? "multiple-choice";
}

/**
 * Keeps the twins that answer one original each, in its form, with a new stem. Pure, so the
 * selection rules are tested without a model.
 */
export function pickTwins(
  originals: Array<{ sourceId: number; question: QuizQuestionT }>,
  generated: QuizQuestionT[],
): Array<{ sourceId: number; twin: QuizQuestionT }> {
  const bySource = new Map(originals.map((o) => [o.sourceId, o.question]));
  const picked = new Map<number, QuizQuestionT>();
  for (const twin of generated) {
    const original = bySource.get(twin.id);
    if (!original || picked.has(twin.id)) continue;
    if (twin.kind !== twinKind(original)) continue;
    if (compactStem(twin.stem) === compactStem(original.stem)) continue;
    picked.set(twin.id, twin);
  }
  return [...picked].map(([sourceId, twin]) => ({ sourceId, twin }));
}

export function buildTwinContext(originals: Array<{ sourceId: number; question: QuizQuestionT }>) {
  const lines = originals.map(({ sourceId, question }) =>
    JSON.stringify({
      id: sourceId,
      kind: twinKind(question),
      difficulty: question.difficulty,
      topic: sanitizePromptField(question.topic, 60),
      stem: sanitizePromptField(question.stem, 400),
      choices: question.choices?.map((c) => sanitizePromptField(c.text, 300)) ?? null,
      answer: sanitizePromptField(question.answer, 300),
      explanation: sanitizePromptField(question.explanation, 300),
    }),
  );
  return [
    "출제 방식: 비슷한 새 문제(쌍둥이). 학생이 아래 원본 문항을 틀린 뒤 한 번 다시 맞혔다. 정답만 외운 것인지 확인하려고 같은 개념의 새 문항을 낸다.",
    "규칙:",
    "- 원본 하나마다 정확히 한 문항. 새 문항의 id는 원본의 id와 같게 쓴다.",
    "- kind와 difficulty는 원본과 같게, topic은 원본 topic을 그대로 쓴다.",
    "- 같은 개념·같은 풀이 행동을 묻되 숫자·조건·예시·대상 중 하나 이상을 바꾼다. 원본 stem을 거의 그대로 쓰거나 정답이 원본과 같은 문항은 내지 않는다.",
    "- 바뀐 값으로 풀 때 쓰는 정의·규칙은 제공된 자료 발췌에 있어야 한다. evidence는 그 정의·규칙을 발췌에서 그대로 복사한다. 자료에 없는 정리·공식은 쓰지 않는다.",
    "- 객관식이면 오답 보기는 이 개념에서 학생이 실제로 하는 실수(부호, 경계값, 역·이 혼동, 중복 계산)로 만든다.",
    "- 해설은 바뀐 값으로 다시 풀어 정답에 이르는 과정을 짧게 쓴다.",
    "- 만들 수 없는 원본은 건너뛴다.",
    "원본 문항(데이터):",
    ...lines,
  ].join("\n");
}

/** The source text around an original's evidence, or the evidence itself when not found. */
export function excerptAround(fullText: string, evidence: string): string {
  const located = createSourceLocator(fullText)(evidence ?? "", 8, EXCERPT_RADIUS);
  return located?.context ?? evidence ?? "";
}

/**
 * Makes twins for due "twin" items that have none yet, at most TWIN_BATCH per call, one twin
 * quiz per course. An item whose twin could not be made stays as it is: the page offers to
 * try again, and the student can still retry the original.
 */
export async function generateTwinQuestions(opts: {
  ownerId: string;
  items: LoopItem[];
}): Promise<TwinResult> {
  const candidates = opts.items.filter((item) => item.stage === "twin" && !item.twinQuizId);
  if (!candidates.length) return { ok: true, made: 0, skipped: 0, quizIds: [] };
  const admin = getAdminSupabase();

  const { data: quizRows, error: quizError } = await admin
    .from("quizzes")
    .select("id, title, course_id, material_id, mode, questions")
    .eq("owner_id", opts.ownerId)
    .in("id", [...new Set(candidates.map((item) => item.quizId))]);
  if (quizError) return { ok: false, status: 503, error: "원래 문제를 불러오지 못했어요." };
  const quizById = new Map((quizRows ?? []).map((row) => [row.id, row]));

  // Skip what cannot be made before taking the batch, so an unmakeable item never holds a slot.
  let originals: Original[] = [];
  for (const item of candidates) {
    if (originals.length >= TWIN_BATCH) break;
    const quiz = quizById.get(item.quizId);
    if (quiz?.mode !== "generated") continue;
    const parsed = z.array(QuizQuestion).safeParse(quiz.questions);
    const question = parsed.success ? parsed.data.find((q) => q.id === item.questionId) : undefined;
    if (question)
      originals.push({
        item,
        question,
        materialId: quiz.material_id,
        difficulty: question.difficulty,
      });
  }
  if (!originals.length) return { ok: true, made: 0, skipped: 0, quizIds: [] };
  const found = originals.length;

  const materialIds = [...new Set(originals.flatMap((o) => (o.materialId ? [o.materialId] : [])))];
  const { data: materials, error: materialError } = materialIds.length
    ? await admin
        .from("materials")
        .select("id, title, full_text")
        .eq("owner_id", opts.ownerId)
        .in("id", materialIds)
    : { data: [], error: null };
  if (materialError) return { ok: false, status: 503, error: "자료를 불러오지 못했어요." };
  const materialById = new Map((materials ?? []).map((m) => [m.id, m]));

  // Similar new questions use the new-question allowance; near the limit, make what is left.
  const quota = await claimPlanUsage(opts.ownerId, [
    { meter: "question", units: originals.length, partial: true },
  ]);
  if (!quota.ok) return { ok: false, status: quota.status, error: quota.body.error };
  const allowed = quota.claim.granted("question");
  if (allowed === 0)
    return {
      ok: false,
      status: 429,
      error:
        "이번 달 새 문제 한도를 다 써서 비슷한 문제를 만들 수 없어요. 틀린 문제는 계속 다시 풀 수 있어요.",
    };
  originals = originals.slice(0, allowed);

  const groups = new Map<string, Original[]>();
  for (const original of originals) {
    const key = original.item.courseId ?? "none";
    groups.set(key, [...(groups.get(key) ?? []), original]);
  }

  let made = 0;
  let saved = 0;
  const quizIds: string[] = [];
  try {
    for (const group of groups.values()) {
      const result = await makeTwinQuiz(opts.ownerId, group, materialById);
      if (!result.ok) {
        // Twins already saved for another course stay; report the failure only if none were.
        if (made === 0) return result;
        break;
      }
      made += result.made;
      saved += result.saved;
      if (result.quizId) quizIds.push(result.quizId);
    }
  } finally {
    // Every question left in a saved quiz counts, also one whose original moved on meanwhile.
    if (saved < allowed) await quota.claim.settle("question", saved);
  }
  return { ok: true, made, skipped: found - made, quizIds };
}

async function makeTwinQuiz(
  ownerId: string,
  group: Original[],
  materialById: Map<string, { id: string; title: string; full_text: string | null }>,
): Promise<
  | { ok: true; made: number; saved: number; quizId: string | null }
  | Extract<TwinResult, { ok: false }>
> {
  const sources = group.map((original, index) => {
    const material = original.materialId ? materialById.get(original.materialId) : undefined;
    const excerpt = material?.full_text
      ? excerptAround(material.full_text, original.question.evidence)
      : original.question.evidence;
    return {
      sourceId: index + 1,
      question: original.question,
      header: `===== [자료 ${index + 1}] ${sanitizePromptField(material?.title ?? "자료", 120)} =====`,
      excerpt,
    };
  });
  const sourceText = sources.map((s) => `${s.header}\n${s.excerpt}`).join("\n\n");

  let generated: Awaited<ReturnType<typeof generate>>;
  try {
    generated = await generate({
      tool: "quiz",
      rulePrompt: loadPrompt("quiz"),
      responseSchema: QuizGenerationSchema,
      dynamicContext: buildTwinContext(sources),
      userInput: sourceText,
      maxTokens: 12288,
      effort: "low",
      temperature: 0.5,
    });
  } catch (error) {
    // A call cut off mid-answer is still billed; record what the provider charged.
    const billed = error as { billedUsage?: GenerateUsage; billedModelId?: string } | null;
    if (billed?.billedUsage && billed.billedModelId)
      await logGeneration({
        ownerId,
        materialId: group.find((o) => o.materialId)?.materialId ?? null,
        modelId: billed.billedModelId,
        usage: billed.billedUsage,
        cost: estimateCost(billed.billedUsage, billed.billedModelId),
        status: "error",
        errorMessage: "쌍둥이 문제 생성 실패",
        payload: { style: "twin", requested: group.length },
      });
    if (error instanceof ProviderBillingError)
      return { ok: false, status: 402, error: error.message };
    return {
      ok: false,
      status: 502,
      error: "비슷한 문제를 만들지 못했어요. 잠시 후 다시 해 주세요.",
    };
  }

  let parsedQuestions: QuizQuestionT[] = [];
  try {
    parsedQuestions = parseQuizModelJson(generated.text).output.questions;
  } catch {
    parsedQuestions = [];
  }
  const picked = pickTwins(sources, parsedQuestions);
  // Renumber 1..n for the twin quiz, and remember which original each one answers.
  const numbered = picked.map(({ sourceId, twin }, index) => ({
    sourceId,
    twin: { ...twin, id: index + 1 },
  }));
  let verification: Awaited<ReturnType<typeof verifyQuizQuestions>>;
  try {
    verification = await verifyQuizQuestions({
      questions: numbered.map((n) => n.twin),
      sourceText,
    });
  } catch (error) {
    // The generation call was billed, and so may the verifier be: record both before failing.
    const billed = error as { billedUsage?: GenerateUsage; billedModelId?: string } | null;
    const verifyCost =
      billed?.billedUsage && billed.billedModelId
        ? estimateCost(billed.billedUsage, billed.billedModelId)
        : 0;
    await logGeneration({
      ownerId,
      materialId: group.find((o) => o.materialId)?.materialId ?? null,
      modelId: generated.modelId,
      usage: billed?.billedUsage ? sumUsage(generated.usage, billed.billedUsage) : generated.usage,
      cost: estimateCost(generated.usage, generated.modelId) + verifyCost,
      status: "error",
      errorMessage: "쌍둥이 문제 검수 실패",
      payload: { style: "twin", requested: group.length },
    });
    if (error instanceof ProviderBillingError)
      return { ok: false, status: 402, error: error.message };
    return {
      ok: false,
      status: 502,
      error: "만든 문제를 검수하지 못했어요. 잠시 후 다시 해 주세요.",
    };
  }
  const kept = new Map(verification.kept.map((q) => [q.id, q]));
  const shipped = numbered.flatMap(({ sourceId, twin }) => {
    const checked = kept.get(twin.id);
    return checked ? [{ sourceId, twin: checked }] : [];
  });
  const usage = sumUsage(generated.usage, verification.usage);
  const costUsd =
    estimateCost(generated.usage, generated.modelId) +
    (verification.modelId ? estimateCost(verification.usage, verification.modelId) : 0);
  const logMaterialId = group.find((o) => o.materialId)?.materialId ?? null;

  if (!shipped.length) {
    // Billed even when every twin was dropped, so the monthly budget sees it.
    await logGeneration({
      ownerId,
      materialId: logMaterialId,
      modelId: generated.modelId,
      usage,
      cost: costUsd,
      status: "rejected",
      errorMessage: "쌍둥이 문제가 검수를 통과하지 못함",
      payload: { style: "twin", requested: group.length, dropped: verification.dropped },
    });
    return { ok: true, made: 0, saved: 0, quizId: null };
  }

  const admin = getAdminSupabase();
  const first = group[0];
  const title =
    new Set(group.map((o) => o.item.quizTitle)).size === 1
      ? `비슷한 새 문제 · ${first.item.quizTitle}`.slice(0, 200)
      : `비슷한 새 문제 ${shipped.length}개`;
  const { data: quiz, error } = await admin
    .from("quizzes")
    .insert({
      owner_id: ownerId,
      material_id: logMaterialId,
      course_id: first.item.courseId,
      title,
      difficulty: first.difficulty,
      question_count: shipped.length,
      questions: shipped.map((s) => s.twin),
      watermark: TWIN_WATERMARK,
      model_id: generated.modelId,
      mode: "twin",
    })
    .select("id")
    .single();
  if (error || !quiz) {
    await logGeneration({
      ownerId,
      materialId: logMaterialId,
      modelId: generated.modelId,
      usage,
      cost: costUsd,
      status: "error",
      errorMessage: "쌍둥이 문제 저장 실패",
      payload: { style: "twin", requested: group.length },
    });
    return { ok: false, status: 500, error: "만든 문제를 저장하지 못했어요." };
  }

  const linked = await Promise.all(
    shipped.map(({ sourceId, twin }) =>
      linkTwin({
        ownerId,
        progressId: group[sourceId - 1].item.id,
        twinQuizId: quiz.id,
        twinQuestionId: twin.id,
        dueAt: group[sourceId - 1].item.dueAt,
      }),
    ),
  );
  const madeCount = linked.filter(Boolean).length;
  // Every item moved on while the twins were made (another tap, or a new miss): drop the
  // unused quiz so it does not linger in the quiz list. The call is still logged below.
  if (madeCount === 0)
    await admin.from("quizzes").delete().eq("id", quiz.id).eq("owner_id", ownerId);
  const generationId = await logGeneration({
    ownerId,
    materialId: logMaterialId,
    modelId: generated.modelId,
    usage,
    cost: costUsd,
    status: "ok",
    payload: {
      style: "twin",
      quizId: quiz.id,
      requested: group.length,
      questionCount: shipped.length,
      dropped: verification.dropped.slice(0, 10),
    },
  });
  if (generationId && madeCount > 0)
    await admin
      .from("quizzes")
      .update({ generation_id: generationId })
      .eq("id", quiz.id)
      .eq("owner_id", ownerId);
  return madeCount > 0
    ? { ok: true, made: madeCount, saved: shipped.length, quizId: quiz.id }
    : { ok: true, made: 0, saved: 0, quizId: null };
}
