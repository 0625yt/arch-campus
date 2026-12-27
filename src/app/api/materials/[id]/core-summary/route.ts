import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { AI_RESERVE_USD } from "@/lib/ai-budget";
import { tryGetOwnerId } from "@/lib/auth";
import { estimateCost, generate, getModelVendor } from "@/lib/claude";
import { CORE_SUMMARY_VERSION, readCoreSummary } from "@/lib/core-summary";
import { logGenerationUsage } from "@/lib/data/generation-log";
import {
  AiCallsDisabledError,
  assertInputTokenBudget,
  ProviderBillingError,
  ProviderCooldownError,
} from "@/lib/llm-efficiency";
import { guardRateLimit } from "@/lib/ratelimit";
import { SummarizeOutput } from "@/lib/schemas";
import {
  CORE_SUMMARY_PROMPT,
  prepareCoreSummary,
  validateCoreSummary,
} from "@/lib/services/core-summary";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";

export const maxDuration = 100;
const RUN_LIFETIME_MS = 120_000;

function failure(error: string, status: number) {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authenticatedOwner = await tryGetOwnerId();
  if (!authenticatedOwner) return failure("로그인이 필요해요.", 401);
  const ownerId = authenticatedOwner;
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return failure("자료를 찾을 수 없어요.", 404);

  const materialId = id.data;
  const db = getAdminSupabase();
  const { data, error } = await db
    .from("materials")
    .select("summary_payload,last_summarized_at,type")
    .eq("id", materialId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (error) return failure("저장된 요약을 읽지 못했어요.", 503);
  if (!data || data.type === "exam") return failure("자료를 찾을 수 없어요.", 404);

  const raw = data.summary_payload;
  const cached = readCoreSummary(raw);
  if (cached) return NextResponse.json({ ok: true, summary: cached });
  const full = SummarizeOutput.safeParse(raw);
  if (!full.success || !raw || typeof raw !== "object" || Array.isArray(raw))
    return failure("먼저 전체 요약을 만들어 주세요.", 422);

  const { coreRun: previous, ...payload } = raw;
  const version = data.last_summarized_at;
  const priorCore = payload.coreSummary;
  const cacheRun =
    priorCore &&
    typeof priorCore === "object" &&
    !Array.isArray(priorCore) &&
    typeof priorCore.runId === "string"
      ? priorCore.runId
      : null;
  const previousRun =
    previous && typeof previous === "object" && !Array.isArray(previous) ? previous : null;
  const active = typeof previousRun?.id === "string" ? previousRun.id : null;
  const expiresAt = typeof previousRun?.expiresAt === "number" ? previousRun.expiresAt : 0;
  const runningMessage = "이 자료의 핵심 요약을 만드는 중이에요. 잠시 후 다시 열어 주세요.";
  if (active && expiresAt > Date.now()) return failure(runningMessage, 409);

  const input = prepareCoreSummary(full.data);
  const context = `응답에는 overview, review와 ${input.groups.map((group) => group.key).join(", ")}을 포함한다. 본문 전체 목표 분량은 ${Math.floor(input.maxChars * 0.9)}자, 각 묶음 본문은 약 ${Math.floor((input.maxChars / input.groups.length) * 0.8)}자다. 묶음별 포인트는 짧은 2~4문장으로 나눈다. 필요한 공식과 조건은 details에 넣고 관련 없는 숫자와 예시를 추가하지 않는다.`;
  try {
    assertInputTokenBudget([CORE_SUMMARY_PROMPT, context, input.userInput]);
  } catch {
    return failure(
      "전체 요약이 너무 길어요. 단원별로 나눈 자료에서 핵심 요약을 만들어 주세요.",
      422,
    );
  }

  // Conditional updates bind the claim and save to this exact version of the full summary.
  const runId = randomUUID();
  async function write(next: Json, expectedRun: string | null) {
    const query = db
      .from("materials")
      .update({ summary_payload: next })
      .eq("id", materialId)
      .eq("owner_id", ownerId);
    if (version === null) query.is("last_summarized_at", null);
    else query.eq("last_summarized_at", version);
    if (cacheRun === null) query.is("summary_payload->coreSummary->>runId", null);
    else query.eq("summary_payload->coreSummary->>runId", cacheRun);
    if (expectedRun === null) query.is("summary_payload->coreRun->>id", null);
    else query.eq("summary_payload->coreRun->>id", expectedRun);
    return query.select("id").maybeSingle();
  }
  const claimed = await write(
    { ...payload, coreRun: { id: runId, expiresAt: Date.now() + RUN_LIFETIME_MS } },
    active,
  );
  if (claimed.error)
    return failure("핵심 요약을 시작하지 못했어요. 잠시 후 다시 시도해 주세요.", 503);
  if (!claimed.data) return failure(runningMessage, 409);

  let stored = false;
  try {
    const blocked = await guardRateLimit("ai", ownerId, { aiReserveUsd: AI_RESERVE_USD.summary });
    if (blocked) return blocked;
    const result = await generate({
      tool: "summarize",
      rulePrompt: CORE_SUMMARY_PROMPT,
      dynamicContext: context,
      userInput: input.userInput,
      responseSchema: input.schema,
      maxTokens: Math.min(8192, Math.max(1000, input.maxChars + 1200)),
      effort: "low",
      temperature: 0.2,
      timeoutMs: 65_000,
    });
    let summary: ReturnType<typeof validateCoreSummary> | null = null;
    let rejection = result.finishReason === "length" ? "output-limit" : "format";
    if (result.finishReason !== "length") {
      try {
        summary = validateCoreSummary(result.text, input);
      } catch (error) {
        if (error instanceof z.ZodError) {
          rejection =
            error.issues
              .map(({ path, code }) => `${path.join(".")}:${code}`)
              .slice(0, 5)
              .join(", ") || rejection;
        }
      }
    }
    await logGenerationUsage({
      owner_id: ownerId,
      material_id: materialId,
      tool: "summary-core",
      model_id: result.modelId,
      model_provider: getModelVendor(result.modelId),
      input_tokens: result.usage.inputTokens,
      output_tokens: result.usage.outputTokens,
      cache_read_tokens: result.usage.cacheReadTokens,
      cache_creation_tokens: result.usage.cacheCreationTokens,
      cost_usd: estimateCost(result.usage, result.modelId),
      status: summary ? "ok" : "error",
      error_message: summary ? null : `핵심 요약 검증 실패 (${rejection})`,
    });
    if (!summary)
      return failure(
        rejection === "output-limit"
          ? "핵심 요약이 끝나기 전에 응답 한도에 도달했어요. 전체 요약은 저장되어 있어요."
          : "핵심 요약의 형식이 맞지 않았어요. 전체 요약은 저장되어 있어요. 다시 시도해 주세요.",
        502,
      );

    const saved = await write(
      { ...payload, coreSummary: { version: CORE_SUMMARY_VERSION, runId, content: summary } },
      runId,
    );
    if (saved.error) return failure("핵심 요약을 저장하지 못했어요. 다시 시도해 주세요.", 503);
    if (!saved.data) return failure("전체 요약이 바뀌었어요. 페이지를 새로고침해 주세요.", 409);
    stored = true;
    return NextResponse.json({ ok: true, summary });
  } catch (error) {
    if (error instanceof ProviderBillingError) return failure(error.message, 402);
    if (error instanceof AiCallsDisabledError || error instanceof ProviderCooldownError)
      return failure(error.message, 503);
    return failure("핵심 요약을 완료하지 못했어요. 잠시 후 다시 시도해 주세요.", 502);
  } finally {
    if (!stored) {
      // If the full summary was replaced during generation, this leaves the new record alone.
      const released = await write(payload, runId);
      if (released.error) console.error("[summary-core] claim release failed", released.error.code);
    }
  }
}
