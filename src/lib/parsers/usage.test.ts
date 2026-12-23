import { beforeEach, expect, it, vi } from "vitest";

const { insert } = vi.hoisted(() => ({ insert: vi.fn() }));
vi.mock("../supabase/admin", () => ({ getAdminSupabase: () => ({ from: () => ({ insert }) }) }));

import { ExtractionUsageError } from "./types";
import { recordExtractionUsage } from "./usage";

const result = {
  text: "private document",
  modelId: "claude-haiku-4-5",
  usage: { inputTokens: 100, outputTokens: 50, cacheReadTokens: 0, cacheCreationTokens: 0 },
  finishReason: "length",
};
const stored = (data: { id: string } | null, error: { message: string } | null) => ({
  select: () => ({ single: async () => ({ data, error }) }),
});
beforeEach(() => insert.mockReturnValue(stored({ id: "generation" }, null)));
it("records a discarded/truncated OCR response once without retaining document text", async () => {
  await recordExtractionUsage("owner-a", result);
  expect(insert).toHaveBeenCalledOnce();
  expect(insert).toHaveBeenCalledWith(
    expect.objectContaining({
      owner_id: "owner-a",
      tool: "pdf-ocr",
      model_provider: "anthropic",
      status: "rejected",
      input_tokens: 100,
      output_tokens: 50,
      cost_usd: 0.00035,
    }),
  );
  expect(JSON.stringify(insert.mock.calls[0])).not.toContain(result.text);
});
it("surfaces a metering failure so extraction cannot silently bypass cost accounting", async () => {
  insert.mockReturnValue(stored(null, { message: "private database error" }));
  await expect(recordExtractionUsage("owner-a", result)).rejects.toBeInstanceOf(
    ExtractionUsageError,
  );
});
