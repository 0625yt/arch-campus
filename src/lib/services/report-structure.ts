import "server-only";
import type { z } from "zod";
import type { ReportType } from "@/lib/assignment-types";
import type { DraftOutputModeT } from "@/lib/assignment-workspace";
import { estimateCost, generate, getModelIdFor, getModelVendor } from "@/lib/claude";
import { ProviderBillingError } from "@/lib/llm-efficiency";
import { loadPrompt } from "@/lib/prompts";
import {
  AssignmentTableResponse,
  parseModelJson,
  ReportSection,
  ReportStructureOutput,
  type ReportStructureOutputT,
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

export type { ReportType } from "@/lib/assignment-types";
export type ReportAudience = "교수님" | "조교" | "학우 발표용";

export interface ReportStructureMaterialInput {
  id: string;
  title: string;
  pages?: number | null;
  fullText: string;
}

export interface ReportStructureInput {
  ownerId: string;
  topic: string;
  reportType: ReportType;
  targetPages: number;
  audience: ReportAudience;
  constraints?: string;
  notes?: string;
  additionalRequest?: string;
  outputMode?: DraftOutputModeT;
  materials: ReportStructureMaterialInput[];
}

export type ReportStructureResult =
  | {
      ok: true;
      output: ReportStructureOutputT;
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

const ReportStructureResponse = ReportStructureOutput.options[0]
  .omit({ rejected: true })
  .extend({
    sections: ReportSection.required({ draft: true, references: true })
      .extend({ table: AssignmentTableResponse })
      .array()
      .min(3)
      .max(8),
  })
  .required({ rubricChecks: true, evidenceNotes: true });

export async function runReportStructure(
  input: ReportStructureInput,
): Promise<ReportStructureResult> {
  if (!input.topic.trim()) {
    return { ok: false, stage: "input", error: "리포트 주제가 비어 있어요." };
  }
  if (!Number.isFinite(input.targetPages) || input.targetPages < 1 || input.targetPages > 20) {
    return {
      ok: false,
      stage: "input",
      error: "분량은 1~20쪽 사이로 입력해 주세요.",
    };
  }

  const rulePrompt = loadPrompt("report-structure");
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
      tool: "report-structure",
      rulePrompt,
      dynamicContext,
      userInput,
      responseSchema: ReportStructureResponse,
      maxTokens: 8192,
      temperature: 0.4,
    });
  } catch (e) {
    await logGeneration({
      ownerId: input.ownerId,
      // 라우팅 실제 모델과 일치(2026-07-24 Flash-Lite로 변경됨). 하드코딩 금지.
      modelId: getModelIdFor("report-structure"),
      status: "error",
      errorMessage: e instanceof Error ? e.message : String(e),
    });
    return {
      ok: false,
      stage: "ai",
      error:
        e instanceof ProviderBillingError
          ? e.message
          : "리포트 구조를 정리하지 못했어요. 잠시 후 다시 시도해주세요.",
    };
  }

  let output: z.infer<typeof ReportStructureResponse>;
  try {
    output = parseModelJson(ReportStructureResponse, result.text);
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
      error: "리포트 구조 형식이 맞지 않았어요. 다시 시도해주세요.",
    };
  }

  output.watermark = WIZARD_DRAFT_NOTICE;
  output.rubricChecks = verifiedRubricChecks(output.rubricChecks, input.constraints);
  const draftNotes = input.outputMode === "outline" ? undefined : input.notes;
  for (const part of output.sections) {
    sources.checkDraft(part, draftNotes);
    if (input.materials.length) delete part.citationHint;
  }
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

  const pages = fitDraftAllocation(
    output.sections.map((part) => part.estimatedPages),
    input.targetPages,
    0.1,
    10,
    100,
  );
  output.sections.forEach((part, index) => {
    part.estimatedPages = pages[index];
  });
  const parts = output.sections.map((part) => ({
    id: part.order,
    title: part.title,
    draft: part.draft,
    references: part.references,
  }));
  const review = await reviewAssignment({
    kind: input.reportType,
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
    output.sections[index].draft = part.draft;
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
      reportType: input.reportType,
      targetPages: input.targetPages,
      audience: input.audience,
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

function buildDynamicContext(input: ReportStructureInput): string {
  const lines: string[] = [
    `리포트 정보:`,
    `- 리포트 타입: ${input.reportType}`,
    `- 목표 분량: ${input.targetPages}쪽`,
    `- 청중: ${input.audience}`,
  ];
  const sectionHint = sectionCountFor(input.targetPages, input.reportType);
  lines.push(
    "",
    `sections에는 정확히 ${sectionHint.min}개를 넣는다. 서론과 마무리도 섹션으로 센다. estimatedPages 합은 ${input.targetPages}쪽이다. 각 섹션은 0.25쪽 이상이다.`,
  );
  if (input.outputMode) lines.push(outputModeInstruction(input.outputMode));

  return lines.join("\n");
}

function sectionCountFor(
  targetPages: number,
  reportType: ReportType,
): { min: number; max: number } {
  const supported = Math.floor(targetPages / 0.25);
  if (reportType === "실험 보고") return { min: 4, max: Math.min(5, supported) };
  if (reportType === "프로젝트 제안") return { min: 4, max: Math.min(6, supported) };
  if (targetPages <= 2) return { min: 3, max: 4 };
  if (targetPages <= 4) return { min: 3, max: 5 };
  if (targetPages <= 6) return { min: 4, max: 6 };
  return { min: 5, max: 7 };
}

function validateOutput(
  output: ReportStructureOutputT,
  input: ReportStructureInput,
): { ok: true } | { ok: false; reason: string } {
  if (output.rejected) return { ok: true };

  // 1) 섹션 수
  const hint = sectionCountFor(input.targetPages, input.reportType);
  if (output.sections.length < hint.min || output.sections.length > hint.max) {
    return {
      ok: false,
      reason: `${input.targetPages}쪽 리포트에 섹션 ${hint.min}~${hint.max}개가 적정인데 ${output.sections.length}개 나왔어요`,
    };
  }

  // 2) order 1..N 연속
  for (let i = 0; i < output.sections.length; i++) {
    if (output.sections[i].order !== i + 1) {
      return {
        ok: false,
        reason: `섹션 order가 1부터 ${output.sections.length}까지 순서대로 안 박힘`,
      };
    }
  }

  // 3) purpose unique
  const purposes = output.sections.map((s) => s.purpose.trim().slice(0, 20));
  if (new Set(purposes).size < purposes.length) {
    return {
      ok: false,
      reason: `섹션 purpose가 중복됐어요 — 모든 섹션은 다른 목적이어야 함`,
    };
  }

  // 4) keyQuestions가 모두 물음표로 끝남
  for (const section of output.sections) {
    for (const q of section.keyQuestions) {
      const trimmed = q.trim();
      // ASCII "?" + 전각 "？"(U+FF1F) 둘 다 인정 — 한국어 모델이 전각으로 끝낼 때 가드 우회 막음 (CLAUDE.md §4)
      if (!trimmed.endsWith("?") && !trimmed.endsWith("？")) {
        return {
          ok: false,
          reason: `섹션 #${section.order}의 질문이 평서문이에요 (물음표로 끝나야 함): "${trimmed.slice(0, 50)}…"`,
        };
      }
    }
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
    tool: "report-structure",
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
