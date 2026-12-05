import "server-only";
import type { z } from "zod";
import { type DraftOutputModeT, PRESENTATION_SLIDE_COUNT } from "@/lib/assignment-workspace";
import { estimateCost, generate, getModelIdFor, getModelVendor } from "@/lib/claude";
import { ProviderBillingError } from "@/lib/llm-efficiency";
import { loadPrompt } from "@/lib/prompts";
import {
  AssignmentTableResponse,
  PresentationOutput,
  type PresentationOutputT,
  parseModelJson,
} from "@/lib/schemas";
import { applyAssignmentReview, reviewAssignment } from "@/lib/services/assignment-review";
import {
  evidenceNotesForDraft,
  fitDraftAllocation,
  outputModeInstruction,
  verifiedRubricChecks,
} from "@/lib/services/draft-constraints";
import { prepareWizardSources } from "@/lib/services/wizard-sources";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { breakdown } from "@/lib/tokens";
import { WIZARD_DRAFT_NOTICE } from "@/lib/wizard-limits";

export interface PresentationMaterialInput {
  id: string;
  title: string;
  pages?: number | null;
  fullText: string;
}

export type PresentationAudience = "교수님" | "동기" | "신입생" | "외부";
export type PresentationGoal = "이해" | "설득" | "공유" | "토론 유도";

export interface PresentationInput {
  ownerId: string;
  topic: string;
  audience: PresentationAudience;
  durationMin: number;
  slideCount?: number;
  goal: PresentationGoal;
  /** 평가 기준·제약 (예: "실제 사례 30%, 슬라이드 8장 이내") */
  constraints?: string;
  notes?: string;
  additionalRequest?: string;
  outputMode?: DraftOutputModeT;
  /** 자료 없으면 빈 배열 — 그래도 outline은 만들지만 자료 인용 X */
  materials: PresentationMaterialInput[];
}

export type PresentationResult =
  | {
      ok: true;
      output: PresentationOutputT;
      modelId: string;
      usage: {
        inputTokens: number;
        outputTokens: number;
        cacheReadTokens: number;
        cacheCreationTokens: number;
      };
      costUsd: number;
      tokenBudget: ReturnType<typeof breakdown>;
    }
  | {
      ok: false;
      stage: "input" | "ai" | "validation";
      error: string;
    };

const PresentationResponse = PresentationOutput.extend({
  outline: PresentationOutput.shape.outline.element
    .required({ draft: true, references: true })
    .extend({ table: AssignmentTableResponse })
    .array()
    .min(4)
    .max(12),
}).required({ rubricChecks: true, evidenceNotes: true });

export async function runPresentation(input: PresentationInput): Promise<PresentationResult> {
  // 입력 가드
  if (!input.topic.trim()) {
    return { ok: false, stage: "input", error: "발표 주제가 비어 있어요." };
  }
  if (!Number.isInteger(input.durationMin) || input.durationMin < 3 || input.durationMin > 40) {
    return { ok: false, stage: "input", error: "발표 시간은 3~40분으로 입력해 주세요." };
  }
  if (
    input.slideCount !== undefined &&
    !PRESENTATION_SLIDE_COUNT.safeParse(input.slideCount).success
  ) {
    return { ok: false, stage: "input", error: "슬라이드 장수는 4~12장으로 입력해 주세요." };
  }

  const rulePrompt = loadPrompt("presentation");
  const dynamicContext = buildDynamicContext(input);
  const sources = prepareWizardSources(
    input.materials,
    [input.topic, input.constraints, input.notes, input.additionalRequest]
      .filter(Boolean)
      .join(" "),
  );
  const userInput = [
    JSON.stringify({
      topic: input.topic,
      rubric: input.constraints ?? "",
      studentNotes: input.notes ?? "",
      additionalRequest: input.additionalRequest ?? "",
    }),
    sources.prompt || "연결된 참고 자료 없음",
  ].join("\n\n");

  const tokenBudget = breakdown({
    rule: rulePrompt,
    dynamic: dynamicContext,
    user: userInput,
  });

  let result: Awaited<ReturnType<typeof generate>>;
  try {
    result = await generate({
      tool: "presentation",
      rulePrompt,
      dynamicContext,
      userInput,
      responseSchema: PresentationResponse,
      maxTokens: 8192,
      timeoutMs: 38_000,
      temperature: 0.5,
    });
  } catch (e) {
    await logGeneration({
      ownerId: input.ownerId,
      modelId: getModelIdFor("presentation"),
      status: "error",
      errorMessage: e instanceof Error ? e.message : String(e),
    });
    return {
      ok: false,
      stage: "ai",
      error:
        e instanceof ProviderBillingError
          ? e.message
          : "발표 흐름을 정리하지 못했어요. 잠시 후 다시 시도해주세요.",
    };
  }

  let output: z.infer<typeof PresentationResponse>;
  try {
    output = parseModelJson(PresentationResponse, result.text);
  } catch (e) {
    await logGeneration({
      ownerId: input.ownerId,
      modelId: result.modelId,
      usage: result.usage,
      cost: estimateCost(result.usage, result.modelId),
      status: "error",
      errorMessage: `Zod 검증 실패: ${e instanceof Error ? e.message : String(e)}`,
    });
    return {
      ok: false,
      stage: "validation",
      error: "발표 자료 형식이 맞지 않았어요. 다시 시도해주세요.",
    };
  }

  output.watermark = WIZARD_DRAFT_NOTICE;
  output.rubricChecks = verifiedRubricChecks(output.rubricChecks, input.constraints);
  const draftNotes = input.outputMode === "outline" ? undefined : input.notes;
  for (const part of output.outline) {
    sources.checkDraft(part, draftNotes);
  }
  for (const question of output.qaBank) question.references = sources.verify(question.references);
  const validation = validateOutput(output, input);
  if (!validation.ok) {
    await logGeneration({
      ownerId: input.ownerId,
      modelId: result.modelId,
      usage: result.usage,
      cost: estimateCost(result.usage, result.modelId),
      status: "rejected",
      errorMessage: `사후 검증 실패: ${validation.reason}`,
      payload: { output },
    });
    return { ok: false, stage: "validation", error: validation.reason };
  }

  const seconds = fitDraftAllocation(
    output.outline.map((part) => part.estimatedSec),
    input.durationMin * 60,
    10,
    600,
  );
  output.outline.forEach((part, index) => {
    part.estimatedSec = seconds[index];
  });
  const parts = output.outline.map((part) => ({
    id: part.slideNo,
    title: part.title,
    draft: part.draft,
    references: part.references,
    points: part.structure,
    seconds: part.estimatedSec,
  }));
  const review = await reviewAssignment({
    kind: `발표 ${input.durationMin}분`,
    topic: input.topic,
    rubric: input.constraints,
    studentNotes: draftNotes,
    additionalRequest: input.additionalRequest,
    parts,
  });
  const costUsd = estimateCost(result.usage, result.modelId) + (review?.costUsd ?? 0);
  if (review?.billingError) {
    await logGeneration({
      ownerId: input.ownerId,
      modelId: result.modelId,
      usage: result.usage,
      cost: costUsd,
      status: "error",
      errorMessage: review.billingError,
    });
    return { ok: false, stage: "ai", error: review.billingError };
  }
  applyAssignmentReview(review, parts, (part) => sources.checkDraft(part, draftNotes), result);
  parts.forEach((part, index) => {
    output.outline[index].draft = part.draft;
  });
  output.evidenceNotes = evidenceNotesForDraft(
    input.outputMode,
    parts,
    [...new Set([...(review?.reviewed?.notes ?? []), ...(output.evidenceNotes ?? [])])],
    Boolean(input.constraints?.trim() && !output.rubricChecks.length),
  );
  await logGeneration({
    ownerId: input.ownerId,
    modelId: result.modelId,
    usage: result.usage,
    cost: costUsd,
    status: "ok",
    payload: {
      topic: input.topic,
      audience: input.audience,
      durationMin: input.durationMin,
      slideCount: input.slideCount ?? null,
      outputMode: input.outputMode ?? null,
      output,
    },
  });

  return {
    ok: true,
    output,
    modelId: result.modelId,
    usage: result.usage,
    costUsd,
    tokenBudget,
  };
}

function buildDynamicContext(input: PresentationInput): string {
  const lines: string[] = [
    `발표 정보:`,
    `- 청중: ${input.audience}`,
    `- 발표 시간: ${input.durationMin}분 (= ${input.durationMin * 60}초)`,
    `- 목적: ${input.goal}`,
  ];
  const slideHint = slideCountFor(input);
  lines.push(
    "",
    slideHint.min === slideHint.max
      ? `outline은 정확히 ${slideHint.min}장이다. 표지나 마무리도 이 장수에 포함한다.`
      : `outline은 ${slideHint.min}~${slideHint.max}장으로 구성한다.`,
    `estimatedSec 합은 ${input.durationMin * 60}초로 맞춘다.`,
  );
  if (input.outputMode) lines.push(outputModeInstruction(input.outputMode));

  return lines.join("\n");
}

function slideCountFor({
  durationMin,
  slideCount,
}: Pick<PresentationInput, "durationMin" | "slideCount">): { min: number; max: number } {
  if (slideCount !== undefined) return { min: slideCount, max: slideCount };
  if (durationMin <= 5) return { min: 4, max: 5 };
  if (durationMin <= 10) return { min: 6, max: 8 };
  return { min: 8, max: 12 };
}

function validateOutput(
  output: PresentationOutputT,
  input: PresentationInput,
): { ok: true } | { ok: false; reason: string } {
  // 1) 슬라이드 수가 시간에 맞나
  const slideHint = slideCountFor(input);
  if (output.outline.length < slideHint.min || output.outline.length > slideHint.max) {
    return {
      ok: false,
      reason:
        input.slideCount === undefined
          ? `${input.durationMin}분 발표의 권장 장수는 ${slideHint.min}~${slideHint.max}장인데 ${output.outline.length}장이 생성됐어요.`
          : `요청한 ${input.slideCount}장 중 ${output.outline.length}장이 생성됐어요. 다시 시도해 주세요.`,
    };
  }

  // 2) slideNo가 1..N 연속
  for (let i = 0; i < output.outline.length; i++) {
    if (output.outline[i].slideNo !== i + 1) {
      return {
        ok: false,
        reason: `slideNo가 1부터 ${output.outline.length}까지 순서대로 안 박힘 (#${i + 1}번이 ${output.outline[i].slideNo})`,
      };
    }
  }

  // 3) purpose 다양성 — 4장 이상이면 unique purpose가 절반 이상
  if (output.outline.length >= 4) {
    const uniquePurpose = new Set(output.outline.map((s) => s.purpose.trim().slice(0, 16))).size;
    if (uniquePurpose < Math.ceil(output.outline.length / 2)) {
      return {
        ok: false,
        reason: `슬라이드 purpose가 너무 비슷해요 (unique ${uniquePurpose}/${output.outline.length})`,
      };
    }
  }

  // 4) speakerNote 다양성 — 4장 이상이면 첫 12자 unique가 절반 이상
  if (output.outline.length >= 4) {
    const uniqueNote = new Set(output.outline.map((s) => s.speakerNote.trim().slice(0, 12))).size;
    if (uniqueNote < Math.ceil(output.outline.length / 2)) {
      return {
        ok: false,
        reason: `speakerNote가 너무 비슷해요 (unique ${uniqueNote}/${output.outline.length})`,
      };
    }
  }

  const uniqueIntent = new Set(output.qaBank.map((q) => q.intent.trim().slice(0, 12))).size;
  if (uniqueIntent < 4) {
    return {
      ok: false,
      reason: `예상 질문 5개의 intent가 너무 비슷해요 (unique ${uniqueIntent}/5)`,
    };
  }

  return { ok: true };
}

async function logGeneration(opts: {
  ownerId: string;
  modelId: string;
  usage?: {
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheCreationTokens: number;
  };
  cost?: number;
  status: "ok" | "rejected" | "error";
  errorMessage?: string;
  payload?: Record<string, unknown>;
}): Promise<void> {
  const admin = getAdminSupabase();
  const { error } = await admin.from("generations").insert({
    owner_id: opts.ownerId,
    tool: "presentation",
    model_id: opts.modelId,
    model_provider: getModelVendor(opts.modelId),
    input_tokens: opts.usage?.inputTokens ?? 0,
    output_tokens: opts.usage?.outputTokens ?? 0,
    cache_read_tokens: opts.usage?.cacheReadTokens ?? 0,
    cache_creation_tokens: opts.usage?.cacheCreationTokens ?? 0,
    cost_usd: opts.cost ?? 0,
    status: opts.status,
    error_message: opts.errorMessage ?? null,
    payload: opts.payload ?? {},
  });
  if (error) {
    console.error("generations 기록 실패:", error.message);
  }
}
