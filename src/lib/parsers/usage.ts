import { estimateCost, type GenerateResult, getModelVendor } from "../claude";
import { getAdminSupabase } from "../supabase/admin";

import { ExtractionUsageError } from "./types";

/** Meter every successful provider response, including truncated/discarded OCR attempts. */
export async function recordExtractionUsage(
  ownerId: string,
  result: GenerateResult,
): Promise<void> {
  const { error } = await getAdminSupabase()
    .from("generations")
    .insert({
      owner_id: ownerId,
      tool: "pdf-ocr",
      model_id: result.modelId,
      model_provider: getModelVendor(result.modelId),
      status:
        result.finishReason === "length" || result.finishReason === "error" ? "rejected" : "ok",
      input_tokens: result.usage.inputTokens,
      output_tokens: result.usage.outputTokens,
      cache_read_tokens: result.usage.cacheReadTokens,
      cache_creation_tokens: result.usage.cacheCreationTokens,
      cost_usd: estimateCost(result.usage, result.modelId),
      payload: { extraction: true, finishReason: result.finishReason ?? null },
    });
  if (error)
    throw new ExtractionUsageError(
      "문자 인식 사용량을 기록하지 못해 중단했어요. 잠시 후 다시 시도해주세요.",
    );
}
