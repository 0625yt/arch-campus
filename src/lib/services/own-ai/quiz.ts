import "server-only";
import { z } from "zod";
import { listPreviousQuizStems } from "@/lib/data/quizzes";
import { OWN_AI_MAX_PROMPT_CHARS, type OwnAiQuizDone, type OwnAiRun } from "@/lib/own-ai-protocol";
import { loadPrompt } from "@/lib/prompts";
import { missingQuizKinds, selectQuizQuestions } from "@/lib/quiz-blueprint";
import {
  addQuotaSpares,
  allocateKindCounts,
  missingKindCounts,
  QUIZ_KINDS,
  splitKindCounts,
} from "@/lib/quiz-composition";
import { QuizGenerationSchema } from "@/lib/quiz-generation-schema";
import { parseQuizModelJson, type QuizQuestionT } from "@/lib/schemas";
import { logServerError } from "@/lib/server-log";
import {
  buildQuizContext,
  compactForQuiz,
  hasUsableMaterialText,
  isOcrLikeMaterial,
  logGeneration,
  mergeMaterials,
  normalizeQuizQuestions,
  type QuizMaterialInput,
  splitIntoChunks,
} from "@/lib/services/quiz";
import { QuizRequestBody, resolveQuizRequest } from "@/lib/services/quiz-request";
import {
  applyQuizVerdicts,
  type GroundedQuizQuestion,
  groundQuizQuestions,
  QUIZ_VERIFY_BATCH,
  QuizVerdicts,
  quizVerifyContext,
  quizVerifyItems,
} from "@/lib/services/quiz-verifier";
import { detectSubject } from "@/lib/subject-detector";
import { getAdminSupabase } from "@/lib/supabase/admin";
import {
  areNearDuplicateQuestions,
  areNearDuplicateStems,
  balanceMultipleChoiceAnswers,
  fingerprint,
  questionFingerprint,
  stripChoicesFromStem,
  validateEvidence,
  validateQuestionIntegrity,
} from "@/lib/validate-quiz";
import {
  composePrompt,
  fail,
  OwnAiBase,
  type OwnAiOutcome,
  ownAiModelId,
  shortHash,
} from "./shared";

const SOURCE_CHARS = 90_000;
const SPARE_PER_BATCH = 2;

export const OwnAiQuizBody = OwnAiBase.extend({
  materialId: z.uuid(),
  /** Becomes the quiz id, so a lost response can be retried without saving twice. */
  runId: z.uuid(),
  request: QuizRequestBody,
});

async function findSavedQuiz(ownerId: string, runId: string, requested: number) {
  const { data, error } = await getAdminSupabase()
    .from("quizzes")
    .select("id, question_count")
    .eq("id", runId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (error) throw new Error("저장한 문제를 확인하지 못했어요. 다시 시도해 주세요.");
  return data
    ? {
        status: "done" as const,
        result: {
          ok: true as const,
          done: true as const,
          quizId: data.id,
          requested: Math.max(requested, data.question_count),
          generated: data.question_count,
        },
      }
    : null;
}

export async function stepOwnAiQuiz(
  ownerId: string,
  body: z.infer<typeof OwnAiQuizBody>,
): Promise<OwnAiOutcome<OwnAiQuizDone>> {
  if (body.request.style === "paper")
    return fail(422, "시험지 형식은 아직 arch campus AI로만 만들 수 있어요.");
  const saved = await findSavedQuiz(ownerId, body.runId, body.request.count);
  if (saved) return saved;

  const request = await resolveQuizRequest(ownerId, body.materialId, body.request);
  if (!request.ok) return fail(request.status, request.error);
  if (request.kind === "exam")
    return fail(422, "기출 문제 가져오기는 arch campus AI로만 할 수 있어요.");

  const { primary, count, kinds, kindCounts, courseDefaultRequest } = request;
  const { difficulty, scope, intentNote } = body.request;
  const materials: QuizMaterialInput[] = request.materialsInOrder.map((material) => ({
    materialId: material.id,
    title: material.title,
    type: material.type,
    fullText: material.full_text ?? "",
    pageCount: material.page_count,
    mimeType: material.mime_type,
  }));
  if (!hasUsableMaterialText(materials[0].fullText))
    return fail(422, "자료 본문이 너무 짧거나 읽히지 않아 문제를 만들 수 없어요.");
  const usable = materials.filter((material) => hasUsableMaterialText(material.fullText));
  const source = mergeMaterials(usable).text;
  const previousStems = await listPreviousQuizStems({
    ownerId,
    materialIds: usable.map((material) => material.materialId),
    limit: 50,
  });
  const allowedKinds = kinds.length ? kinds : (["multiple-choice"] as const);

  // Any change to the source or the request makes earlier answers unusable.
  const key = shortHash(
    JSON.stringify([
      source,
      count,
      kinds,
      kindCounts,
      courseDefaultRequest,
      difficulty,
      scope,
      intentNote,
    ]),
  );
  const compact = compactForQuiz(source, SOURCE_CHARS);
  const sizes = splitIntoChunks(count);
  const batchCounts = kindCounts ? splitKindCounts(kindCounts, sizes) : undefined;
  const pages = compact.split(/(?=^=== Page \d+ ===$)/m).filter(Boolean);
  const broadScope = !scope.trim() || /전체|골고루|전반|all\b/iu.test(scope);
  const inputs = sizes.map((_, i) =>
    broadScope && pages.length >= sizes.length * 2
      ? pages
          .slice(
            Math.floor((i * pages.length) / sizes.length),
            Math.floor(((i + 1) * pages.length) / sizes.length),
          )
          .join("")
      : compact,
  );
  const rules = loadPrompt("quiz");
  const context = (extra: {
    requestedCount: number;
    kinds?: typeof kinds;
    kindCounts?: typeof kindCounts;
    previousStems: string[];
    chunkHint?: { index: number; total: number };
  }) =>
    buildQuizContext({
      title: primary.title,
      type: primary.type,
      difficulty,
      pageCount: primary.page_count ?? undefined,
      isMetadataOnly: false,
      parserWarnings: [],
      classification: null,
      fullText: source,
      subject: detectSubject({ classificationDomain: null, materialTitle: primary.title }),
      scope,
      intentNote,
      examInstruction: courseDefaultRequest,
      multiMaterial: usable.length > 1 ? usable : null,
      ...extra,
    });

  // 1) Draft questions, one prompt per batch.
  const drafts: string[] = [];
  const runs: OwnAiRun[] = [];
  for (const [i, size] of sizes.entries()) {
    const id = `g${i}-${key}`;
    const output = body.outputs[id];
    if (output !== undefined) {
      drafts.push(output);
      continue;
    }
    runs.push({
      id,
      tier: "standard",
      json: true,
      prompt: composePrompt({
        rules,
        context: context({
          requestedCount: size + SPARE_PER_BATCH,
          kinds,
          kindCounts: batchCounts ? addQuotaSpares(batchCounts[i], SPARE_PER_BATCH) : undefined,
          previousStems,
          chunkHint: sizes.length > 1 ? { index: i, total: sizes.length } : undefined,
        }),
        data: inputs[i],
        schema: QuizGenerationSchema,
      }),
    });
  }
  // Drafts, one possible top-up and the check.
  const baseTotal = sizes.length + Math.ceil(count / QUIZ_VERIFY_BATCH);
  if (runs.length) return { status: "pending", runs, done: drafts.length, total: baseTotal };

  // 2) Keep only questions whose quote, structure and wording pass the same checks as ours.
  let watermark = "";
  const collected: QuizQuestionT[] = [];
  const add = (raw: string) => {
    let output: ReturnType<typeof parseQuizModelJson>["output"];
    try {
      output = parseQuizModelJson(raw).output;
    } catch {
      return;
    }
    if (output.rejected) return;
    watermark ||= output.watermark;
    const { kept } = validateEvidence(output.questions, source, {
      isMetadataOnly: false,
      allowOcrFuzzy: usable.some(isOcrLikeMaterial),
    });
    for (const q of kept) q.stem = stripChoicesFromStem(q.stem, q.choices);
    const sound = validateQuestionIntegrity(kept, { allowedKinds, sourceText: source }).kept;
    for (const q of sound) {
      const stems = [...previousStems, ...collected.map((prior) => prior.stem)];
      const duplicate =
        stems.some(
          (stem) =>
            fingerprint(stem) === fingerprint(q.stem) || areNearDuplicateStems(stem, q.stem),
        ) ||
        collected.some(
          (prior) =>
            questionFingerprint(prior) === questionFingerprint(q) ||
            areNearDuplicateQuestions(prior, q),
        );
      if (!duplicate) collected.push(q);
    }
  };
  for (const draft of drafts) add(draft);

  const missingKinds = missingQuizKinds(collected, count, kinds, kindCounts);
  if (collected.length < count || missingKinds.length) {
    const id = `t-${key}`;
    const topUp = body.outputs[id];
    if (topUp === undefined) {
      const target = Math.min(Math.max(count - collected.length, missingKinds.length) + 2, 12);
      const missing = kindCounts ? missingKindCounts(collected, kindCounts) : undefined;
      const topUpCounts = missing ? allocateKindCounts(missing, target) : undefined;
      return {
        status: "pending",
        done: drafts.length,
        total: baseTotal + 1,
        runs: [
          {
            id,
            tier: "standard",
            json: true,
            prompt: composePrompt({
              rules,
              context: context({
                requestedCount: target,
                kinds: topUpCounts
                  ? QUIZ_KINDS.filter((kind) => topUpCounts[kind] > 0)
                  : missingKinds.length
                    ? missingKinds
                    : kinds,
                kindCounts: topUpCounts,
                previousStems: [...previousStems, ...collected.map((q) => q.stem)],
              }),
              data: compact,
              schema: QuizGenerationSchema,
            }),
          },
        ],
      };
    }
    drafts.push(topUp);
    add(topUp);
  }
  if (!collected.length)
    return fail(
      422,
      "내 AI가 만든 문제가 자료 본문 확인을 통과하지 못했어요. 다시 시도해 주세요.",
      true,
    );

  // 3) A second, separate run answers each question from the source before anything is saved.
  const candidates = normalizeQuizQuestions(
    selectQuizQuestions(
      collected,
      count + 10,
      kinds,
      kindCounts ? addQuotaSpares(kindCounts, 10) : undefined,
    ),
    difficulty,
  );
  const { grounded } = groundQuizQuestions(candidates, source);
  const kept: QuizQuestionT[] = [];
  const checks: OwnAiRun[] = [];
  let checked = 0;
  for (const batch of verifyBatches(grounded, scope)) {
    const { data, prompt } = verifyPrompt(batch, scope);
    const id = `v-${shortHash(data)}`;
    const run = (runId: string): OwnAiRun => ({ id: runId, tier: "standard", json: true, prompt });
    let applied = false;
    for (const runId of [id, `${id}-r`]) {
      const output = body.outputs[runId];
      if (output === undefined) {
        checks.push(run(runId));
        applied = true;
        break;
      }
      try {
        kept.push(...applyQuizVerdicts(batch, output).kept);
        applied = true;
        checked++;
        break;
      } catch {
        // Unreadable verdict: ask once more, then give up below.
      }
    }
    if (!applied)
      return fail(
        422,
        "내 AI가 문제의 정답 확인을 마치지 못해 저장하지 않았어요. 다시 시도해 주세요.",
        true,
      );
  }
  if (checks.length)
    return {
      status: "pending",
      runs: checks,
      done: drafts.length + checked,
      total: drafts.length + checked + checks.length,
    };

  const questions = balanceMultipleChoiceAnswers(
    selectQuizQuestions(kept, count, kinds, kindCounts).map((question, index) => ({
      ...question,
      id: index + 1,
    })),
  );
  if (!questions.length)
    return fail(
      422,
      "정답과 근거를 다시 확인했더니 저장할 만한 문제가 없었어요. 다시 시도해 주세요.",
      true,
    );

  const modelId = ownAiModelId(body.provider);
  const { error } = await getAdminSupabase()
    .from("quizzes")
    .insert({
      id: body.runId,
      owner_id: ownerId,
      material_id: primary.id,
      course_id: primary.course_id,
      title: usable.length > 1 ? `${primary.title} 외 ${usable.length - 1}개 묶음` : primary.title,
      difficulty,
      question_count: questions.length,
      questions,
      watermark,
      model_id: modelId,
    });
  if (error) {
    const existing =
      error.code === "23505" ? await findSavedQuiz(ownerId, body.runId, count) : null;
    if (existing) return existing;
    logServerError("[own-ai.quiz] insert failed", error);
    return fail(503, "문제를 저장하지 못했어요. 다시 시도해 주세요.");
  }
  await logGeneration({
    ownerId,
    materialId: primary.id,
    modelId,
    status: "ok",
    payload: {
      ownAi: true,
      quizId: body.runId,
      questionCount: questions.length,
      materialIds: usable.map((material) => material.materialId),
      quality: { requested: count, generated: questions.length },
    },
  });
  return {
    status: "done",
    result: {
      ok: true,
      done: true,
      quizId: body.runId,
      requested: count,
      generated: questions.length,
    },
  };
}

function verifyPrompt(batch: GroundedQuizQuestion[], scope?: string) {
  const data = JSON.stringify({ items: quizVerifyItems(batch) });
  const prompt = composePrompt({
    rules: loadPrompt("quiz-verify"),
    context: quizVerifyContext(batch, scope),
    data,
    schema: QuizVerdicts,
  });
  return { data, prompt };
}

/** Long passages can push a full batch past the desktop app's prompt limit, so split by length too. */
export function verifyBatches(
  questions: GroundedQuizQuestion[],
  scope?: string,
): GroundedQuizQuestion[][] {
  const batches: GroundedQuizQuestion[][] = [];
  for (const question of questions) {
    const last = batches.at(-1);
    if (
      last &&
      last.length < QUIZ_VERIFY_BATCH &&
      verifyPrompt([...last, question], scope).prompt.length <= OWN_AI_MAX_PROMPT_CHARS
    )
      last.push(question);
    else batches.push([question]);
  }
  return batches;
}
