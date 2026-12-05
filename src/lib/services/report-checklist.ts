import "server-only";
import { estimateCost, generate, getModelIdFor, getModelVendor } from "@/lib/claude";
import { ProviderBillingError } from "@/lib/llm-efficiency";
import { loadPrompt } from "@/lib/prompts";
import { ChecklistOutput, type ChecklistOutputT, parseModelJson } from "@/lib/schemas";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { breakdown } from "@/lib/tokens";

/**
 * 과제 요구사항 체크리스트 서비스 — `/api/wizards/report-checklist`에서 호출.
 *
 * 책임: prompt 로드 → 모델 호출 → Zod 검증 → 사후 검증 → generations 기록
 *
 * 사후 검증:
 *   - requirements[].quote는 noticeText의 substring (whitespace tolerant)
 *   - 한 개라도 어기면 ok=false (validation stage)
 *
 * 비용:
 *   - Sonnet 4.6, maxTokens 4096 (체크리스트 길어야 20개)
 *   - 1회 ~ $0.02
 */

export interface ChecklistInput {
  ownerId: string;
  assignmentTitle: string;
  noticeText: string;
  dueAt: string | null;
  extraNotes?: string;
}

export type ChecklistResult =
  | {
      ok: true;
      output: ChecklistOutputT;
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

export async function runReportChecklist(input: ChecklistInput): Promise<ChecklistResult> {
  const trimmedNotice = input.noticeText.trim();
  if (trimmedNotice.length < 30) {
    return {
      ok: false,
      stage: "input",
      error: "공지 내용이 너무 짧아요. LMS 공지·이메일 본문을 30자 이상 붙여주세요.",
    };
  }
  if (trimmedNotice.length > 12_000) {
    return {
      ok: false,
      stage: "input",
      error: "공지 내용이 너무 길어요. 핵심 부분만 12,000자 안으로 잘라주세요.",
    };
  }
  if (!input.assignmentTitle.trim()) {
    return { ok: false, stage: "input", error: "과제 이름을 적어주세요." };
  }

  const rulePrompt = loadPrompt("report-checklist");
  const dynamicContext = buildDynamicContext(input);
  const userInput = buildUserInput(input);

  const tokenBudget = breakdown({ rule: rulePrompt, dynamic: dynamicContext, user: userInput });

  let result: Awaited<ReturnType<typeof generate>>;
  try {
    result = await generate({
      tool: "wizard-assignment",
      rulePrompt,
      dynamicContext,
      userInput,
      maxTokens: 4096,
      temperature: 0.3,
    });
  } catch (e) {
    await logGeneration({
      ownerId: input.ownerId,
      modelId: getModelIdFor("wizard-assignment"),
      status: "error",
      errorMessage: e instanceof Error ? e.message : String(e),
    });
    return {
      ok: false,
      stage: "ai",
      error:
        e instanceof ProviderBillingError
          ? e.message
          : "공지에서 제출 조건을 정리하지 못했어요. 잠시 후 다시 시도해주세요.",
    };
  }

  let output: ChecklistOutputT;
  try {
    output = parseModelJson(ChecklistOutput, result.text);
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
      error: "체크리스트 형식이 맞지 않았어요. 다시 시도해주세요.",
    };
  }

  const costUsd = estimateCost(result.usage, result.modelId);

  if (output.rejected) {
    await logGeneration({
      ownerId: input.ownerId,
      modelId: result.modelId,
      usage: result.usage,
      cost: costUsd,
      status: "rejected",
      payload: { reason: output.reason, assignmentTitle: input.assignmentTitle },
    });
    return { ok: true, output, modelId: result.modelId, usage: result.usage, costUsd, tokenBudget };
  }

  const allRequirements = output.requirements.length;
  const notice = input.noticeText.replace(/\s+/g, " ").trim();
  output.requirements = output.requirements.filter((item) => {
    const quote = item.quote.replace(/\s+/g, " ").trim();
    return quote.length >= 2 && notice.includes(quote);
  });
  if (!output.requirements.length) {
    await logGeneration({
      ownerId: input.ownerId,
      modelId: result.modelId,
      usage: result.usage,
      cost: costUsd,
      status: "rejected",
      errorMessage: "공지 원문에서 확인할 수 있는 인용 없음",
    });
    return {
      ok: false,
      stage: "validation",
      error: "공지에서 확인할 수 있는 조건을 찾지 못했어요. 공지 원문을 확인해 주세요.",
    };
  }
  if (output.requirements.length < allRequirements) {
    output.openQuestions = [
      "원문과 일치하지 않는 조건이 있었어요. 공지를 열어 누락된 요건이 있는지 확인해 주세요.",
      ...(output.openQuestions ?? []),
    ].slice(0, 5);
    // The generated summary may repeat a discarded condition.
    output.headline = `${input.assignmentTitle} · 원문에서 확인한 조건 ${output.requirements.length}개`;
    const weight = { high: 0, mid: 1, low: 2 };
    output.topRisks = [...output.requirements]
      .sort((a, b) => weight[a.weight] - weight[b.weight])
      .slice(0, 3)
      .map((item) => `${item.category} · ${item.title}`);
  }

  await logGeneration({
    ownerId: input.ownerId,
    modelId: result.modelId,
    usage: result.usage,
    cost: costUsd,
    status: "ok",
    payload: { assignmentTitle: input.assignmentTitle, output },
  });

  return { ok: true, output, modelId: result.modelId, usage: result.usage, costUsd, tokenBudget };
}

function buildDynamicContext(input: ChecklistInput): string {
  const lines: string[] = [];
  if (input.dueAt) {
    lines.push(`- 학생이 입력한 마감: ${input.dueAt}`);
  } else {
    lines.push(`- 학생이 입력한 마감: 없음 (공지에서 찾으면 requirements에 박을 것)`);
  }
  return lines.join("\n");
}

function buildUserInput(input: ChecklistInput): string {
  return [
    JSON.stringify({ title: input.assignmentTitle, studentNotes: input.extraNotes ?? "" }),
    `=== 교수님 공지 본문 ===\n${input.noticeText}`,
  ].join("\n\n");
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
    tool: "wizard-assignment",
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
