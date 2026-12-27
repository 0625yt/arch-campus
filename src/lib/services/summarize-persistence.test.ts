import { beforeEach, describe, expect, it, vi } from "vitest";
import { estimateCost } from "@/lib/claude";
import { runSummarize } from "./summarize";

const mocks = vi.hoisted(() => ({
  generate: vi.fn(),
  commit: vi.fn(),
  audit: vi.fn(),
  generations: [] as Array<Record<string, unknown>>,
  updates: [] as Array<{ row: Record<string, unknown>; filters: Array<[string, string]> }>,
}));
vi.mock("./summary-audit", () => ({ auditSummary: mocks.audit }));
vi.mock("@/lib/data/material-job-result", () => ({ commitMaterialJobResult: mocks.commit }));
vi.mock("@/lib/claude", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/claude")>()),
  generate: mocks.generate,
}));
vi.mock("@/lib/classify-material", () => ({
  classifyMaterial: async () => null,
  classificationToContext: () => "",
}));
vi.mock("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => ({
    from: (table: string) => ({
      insert: (row: Record<string, unknown>) => {
        expect(table).toBe("generations");
        mocks.generations.push(row);
        return {
          select: () => ({ single: async () => ({ data: { id: "generation" }, error: null }) }),
        };
      },
      update: (row: Record<string, unknown>) => {
        expect(table).toBe("materials");
        const write = { row, filters: [] as Array<[string, string]> };
        mocks.updates.push(write);
        const query = {
          eq: (key: string, value: string) => {
            write.filters.push([key, value]);
            return write.filters.length === 2 ? Promise.resolve({ error: null }) : query;
          },
        };
        return query;
      },
    }),
  }),
}));

const quote = "표본 크기가 커지면 표준오차는 감소한다.";
const source = Array.from(
  { length: 3 },
  (_, index) => `=== Page ${index + 1} ===\n${quote}\n${"가".repeat(35_000)}`,
).join("\n\n");
const input = {
  ownerId: "owner",
  materialId: "material",
  title: "가상 장문 자료",
  type: "lecture",
  fullText: source,
  sanitizedText: source,
  pageCount: 3,
  parserWarnings: [],
};
const usage = { inputTokens: 100, outputTokens: 20, cacheReadTokens: 0, cacheCreationTokens: 0 };
function response(modelId = "gemini-3.5-flash-lite") {
  return {
    modelId,
    usage,
    text: JSON.stringify({
      leadSentence: "표본 크기와 표준오차의 관계를 정리합니다.",
      blocks: [
        { type: "h2", content: "표본과 오차" },
        { type: "para", content: quote, sourcePage: null, sourceQuote: quote },
        { type: "bullets", items: ["표본 크기", "표준오차"] },
        { type: "callout", tone: "info", content: "표본 크기와 오차의 관계를 확인해요." },
        { type: "callout", tone: "tip", content: "자료의 원문 문장을 함께 확인해요." },
      ],
      keywords: ["표본", "표준오차", "크기"],
      reviewSpots: [{ title: "관계 확인", why: "표본 크기와 표준오차의 관계를 다시 확인해요." }],
      watermark: "이 자료는 학습 보조용입니다.",
    }),
  };
}
beforeEach(() => {
  mocks.generate.mockReset();
  mocks.commit.mockReset();
  mocks.audit.mockReset();
  mocks.commit.mockImplementation(async (options) => options.result);
  mocks.generations.length = 0;
  mocks.updates.length = 0;
  mocks.generate.mockResolvedValue(response());
  mocks.audit.mockImplementation(async ({ summary }) => ({
    summary,
    modelId: "gemini-3.5-flash-lite",
    usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 },
    costUsd: 0,
  }));
});

describe("summary chunk persistence and accounting", () => {
  it("saves the selected summary scope with the full verified content in one job", async () => {
    const output = await runSummarize({
      ...input,
      fullText: quote.repeat(4),
      sanitizedText: quote.repeat(4),
      pageCount: 1,
      summaryScope: "core",
      jobExecution: { jobId: "job", retryCount: 0 },
    });
    expect(output.ok).toBe(true);
    expect(mocks.generate).toHaveBeenCalledOnce();
    expect(mocks.audit).toHaveBeenCalledOnce();
    expect(mocks.commit).toHaveBeenCalledWith(
      expect.objectContaining({
        result: {
          summary: expect.objectContaining({
            requestedScope: "core",
            blocks: expect.arrayContaining([expect.objectContaining({ content: quote })]),
          }),
        },
      }),
    );
  });

  it("retries a native format rejection as JSON and verifies the repaired summary before saving", async () => {
    const broken = response();
    const invalid = JSON.parse(broken.text);
    invalid.blocks = "[{type: para}]";
    mocks.generate.mockResolvedValueOnce({
      ...broken,
      text: JSON.stringify(invalid),
      invalidStructuredOutput: true,
      finishReason: "error",
    });
    const output = await runSummarize({
      ...input,
      fullText: quote.repeat(4),
      sanitizedText: quote.repeat(4),
      pageCount: 1,
    });
    expect(output.ok).toBe(true);
    expect(mocks.generate).toHaveBeenCalledTimes(2);
    expect(mocks.generate.mock.calls[0][0].responseSchema).toBeDefined();
    expect(mocks.generate.mock.calls[1][0].responseSchema).toBeUndefined();
    expect(mocks.audit).toHaveBeenCalledOnce();
    expect(mocks.updates).toHaveLength(1);
    expect(mocks.generations.map((row) => row.status)).toEqual(["error", "ok", "ok"]);
    if (output.ok) expect(output.usage.inputTokens).toBe(200);
  });

  it("decodes a serialized blocks array only when the complete summary validates", async () => {
    const original = response();
    const encoded = JSON.parse(original.text);
    encoded.blocks = JSON.stringify(encoded.blocks);
    mocks.generate.mockResolvedValueOnce({
      ...original,
      text: JSON.stringify(encoded),
      invalidStructuredOutput: true,
      finishReason: "error",
    });
    const output = await runSummarize({
      ...input,
      fullText: quote.repeat(4),
      sanitizedText: quote.repeat(4),
      pageCount: 1,
    });
    expect(output.ok).toBe(true);
    expect(mocks.generate).toHaveBeenCalledOnce();
    expect(mocks.audit).toHaveBeenCalledOnce();
  });

  it("rewrites a summary after a format repair and meters every actual attempt", async () => {
    const broken = response();
    const payload = JSON.parse(broken.text);
    payload.blocks.push({
      type: "table",
      caption: "개념 비교",
      headers: ["항목", "값"],
      rows: ["잘못된 행"],
    });
    mocks.generate.mockResolvedValueOnce({ ...broken, text: JSON.stringify(payload) });
    mocks.audit.mockResolvedValueOnce({
      summary: null,
      error: "원문 불일치",
      issues: ["원문과 반대 의미인 설명"],
      modelId: "gemini-3.5-flash-lite",
      usage,
      costUsd: 0.01,
    });
    const result = await runSummarize({
      ...input,
      fullText: quote.repeat(4),
      sanitizedText: quote.repeat(4),
      pageCount: 1,
    });
    expect(result.ok).toBe(true);
    expect(mocks.generate).toHaveBeenCalledTimes(3);
    expect(mocks.generate.mock.calls[1][0].dynamicContext).toContain(
      "표(type=table)를 사용하지 마세요",
    );
    expect(mocks.generate.mock.calls[2][0].dynamicContext).toContain("원문과 반대 의미인 설명");
    const costs = mocks.generations.reduce((n, g) => n + Number(g.cost_usd ?? 0), 0);
    if (result.ok) expect(result.costUsd).toBeCloseTo(costs, 8);
  });
  it("commits a job summary and completion together without a separate cache write", async () => {
    const jobExecution = { jobId: "job", retryCount: 1 };
    const output = await runSummarize({ ...input, jobExecution });
    expect(output.ok).toBe(true);
    expect(mocks.updates).toHaveLength(0);
    expect(mocks.commit).toHaveBeenCalledTimes(1);
    expect(mocks.commit).toHaveBeenCalledWith(
      expect.objectContaining({
        execution: jobExecution,
        ownerId: "owner",
        materialId: "material",
        result: { summary: expect.any(Object) },
      }),
    );
    expect(mocks.generations.filter((r) => r.tool === "summarize")).toHaveLength(3);
  });

  it("does not save a stale job result through the direct cache path", async () => {
    mocks.commit.mockResolvedValue(null);
    const output = await runSummarize({ ...input, jobExecution: { jobId: "job", retryCount: 0 } });
    expect(output).toMatchObject({ ok: false, stage: "persistence" });
    expect(mocks.updates).toHaveLength(0);
    expect(mocks.generations.filter((r) => r.tool === "summarize")).toHaveLength(3);
  });
  it("meters each actual call once and caches only the merged result", async () => {
    const output = await runSummarize(input);
    expect(output.ok).toBe(true);
    if (!output.ok) return;
    expect(mocks.generate).toHaveBeenCalledTimes(3);
    expect(mocks.generations.filter((r) => r.tool === "summarize")).toHaveLength(3);
    expect(mocks.generations.reduce((sum, row) => sum + Number(row.cost_usd), 0)).toBeCloseTo(
      output.costUsd,
      10,
    );
    expect(mocks.generations.reduce((sum, row) => sum + Number(row.input_tokens), 0)).toBe(
      output.usage.inputTokens,
    );
    expect(mocks.updates).toHaveLength(1);
    expect(mocks.updates[0]).toEqual({
      row: expect.objectContaining({ summary_payload: output.summary }),
      filters: [
        ["id", "material"],
        ["owner_id", "owner"],
      ],
    });
    expect(output.summary.blocks.filter((block) => block.type === "para")).toHaveLength(3);
  });

  it("sums actual per-model costs without re-pricing the aggregate at the last model", async () => {
    const models = ["gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-3.5-flash-lite"];
    for (const model of models) mocks.generate.mockResolvedValueOnce(response(model));
    const output = await runSummarize(input);
    expect(output.ok).toBe(true);
    if (!output.ok) return;
    const expected = models.reduce((sum, model) => sum + estimateCost(usage, model), 0);
    expect(output.costUsd).toBeCloseTo(expected, 10);
    expect(mocks.generations.reduce((sum, row) => sum + Number(row.cost_usd), 0)).toBeCloseTo(
      expected,
      10,
    );
  });

  it("retains billed failed calls without saving partial summaries to the material", async () => {
    mocks.generate.mockImplementation(async ({ dynamicContext }) =>
      dynamicContext.includes("3개 중 1번째 구간")
        ? { ...response(), text: "invalid JSON" }
        : response(),
    );
    const output = await runSummarize(input);
    expect(output.ok).toBe(false);
    if (output.ok) return;
    expect(mocks.generations.filter((r) => r.tool === "summarize")).toHaveLength(4);
    expect(mocks.updates).toHaveLength(0);
    expect(mocks.commit).not.toHaveBeenCalled();
    expect(output.billed?.usage.inputTokens).toBe(400);
    expect(output.billed?.costUsd).toBeCloseTo(
      mocks.generations.reduce((sum, row) => sum + Number(row.cost_usd), 0),
      10,
    );
    expect(output.error).toContain("1번 구간");
  });

  it("keeps single-call summaries metered and cached normally", async () => {
    const output = await runSummarize({ ...input, fullText: quote, sanitizedText: quote });
    expect(output.ok).toBe(true);
    expect(mocks.generate).toHaveBeenCalledTimes(1);
    expect(mocks.generations.filter((r) => r.tool === "summarize")).toHaveLength(1);
    expect(mocks.updates).toHaveLength(1);
  });

  it("commits a summary with generated section labels after clearing only invalid heading citations", async () => {
    const combined = response();
    const payload = JSON.parse(combined.text);
    payload.blocks[0] = {
      type: "h2",
      content: "검정과 추정",
      sourceQuote: "1. 검정과 2. 추정",
      sourcePage: 99,
    };
    mocks.generate.mockResolvedValue({ ...combined, text: JSON.stringify(payload) });
    const shortSource = `=== Page 1 ===\n1. 검정\n${quote}\n2. 추정`;
    const output = await runSummarize({
      ...input,
      fullText: shortSource,
      sanitizedText: shortSource,
      jobExecution: { jobId: "job", retryCount: 0 },
    });
    expect(output.ok).toBe(true);
    if (!output.ok) return;
    expect(output.summary.blocks[0]).toEqual({
      type: "h2",
      content: "검정과 추정",
      sourceQuote: null,
      sourcePage: null,
    });
    expect(output.summary.blocks[1]).toMatchObject({ sourceQuote: quote, sourcePage: 1 });
    expect(mocks.generate).toHaveBeenCalledTimes(1);
    expect(mocks.generations.filter((r) => r.tool === "summarize")).toHaveLength(1);
    expect(mocks.generations[0]).toMatchObject({ status: "ok", cost_usd: output.costUsd });
    expect(mocks.commit).toHaveBeenCalledWith(
      expect.objectContaining({ result: { summary: output.summary } }),
    );
    expect(mocks.updates).toHaveLength(0);
  });

  it("does not cache or commit unsupported body citations even if headings can be normalized", async () => {
    const unsupported = response();
    const payload = JSON.parse(unsupported.text);
    payload.blocks[0].sourceQuote = "생성한 새로운 소제목";
    payload.blocks[1].sourceQuote = "표본 크기가 작아지면 표준오차가 항상 감소한다.";
    mocks.generate.mockResolvedValue({ ...unsupported, text: JSON.stringify(payload) });
    const output = await runSummarize({
      ...input,
      fullText: quote,
      sanitizedText: quote,
      jobExecution: { jobId: "job", retryCount: 0 },
    });
    expect(output).toMatchObject({ ok: false, stage: "validation" });
    expect(mocks.generate).toHaveBeenCalledTimes(2);
    expect(mocks.commit).not.toHaveBeenCalled();
    expect(mocks.updates).toHaveLength(0);
    expect(mocks.generations.filter((r) => r.tool === "summarize")).toHaveLength(2);
    expect(mocks.generations[0]).toMatchObject({
      status: "error",
      cost_usd: estimateCost(usage, unsupported.modelId),
    });
  });

  it("retries only a failed citation once and commits both attempts' actual usage", async () => {
    const invalid = response();
    const payload = JSON.parse(invalid.text);
    payload.blocks[1].sourceQuote = "원문에 없는 문장을 인용한 잘못된 응답입니다.";
    mocks.generate
      .mockResolvedValueOnce({ ...invalid, text: JSON.stringify(payload) })
      .mockResolvedValueOnce(response());
    const output = await runSummarize({
      ...input,
      fullText: quote.repeat(4),
      sanitizedText: quote.repeat(4),
      jobExecution: { jobId: "job", retryCount: 0 },
    });
    expect(output.ok).toBe(true);
    if (!output.ok) return;
    expect(mocks.generate).toHaveBeenCalledTimes(2);
    expect(mocks.audit).toHaveBeenCalledOnce();
    expect(output.usage.inputTokens).toBe(200);
    expect(output.costUsd).toBeCloseTo(2 * estimateCost(usage, invalid.modelId), 10);
    expect(mocks.generations.filter((r) => r.tool === "summarize").map((r) => r.status)).toEqual([
      "error",
      "ok",
    ]);
    expect(mocks.commit).toHaveBeenCalledWith(
      expect.objectContaining({ usage: output.usage, costUsd: output.costUsd }),
    );
  });

  it("preserves the previous material cache when every chunk fails validation", async () => {
    mocks.generate.mockResolvedValue({ ...response(), text: "invalid JSON" });
    const output = await runSummarize(input);
    expect(output).toMatchObject({ ok: false, stage: "ai" });
    expect(mocks.updates).toHaveLength(0);
    expect(mocks.generations.filter((r) => r.tool === "summarize")).toHaveLength(6);
    expect(
      mocks.generations.every((row) => row.status === "error" && Number(row.cost_usd) > 0),
    ).toBe(true);
  });

  it("splits only a repeatedly invalid region and keeps code fences inside JSON text", async () => {
    const text = Array.from(
      { length: 5 },
      (_, i) => `=== Page ${i + 1} ===\n${quote.repeat(4)}`,
    ).join("\n\n");
    const generated = response();
    const summary = JSON.parse(generated.text);
    summary.blocks[1].content = [quote, "", "```c", "int sampleSize = 100;", "```"].join("\n");
    mocks.generate.mockImplementation(async ({ userInput }) =>
      userInput.includes("=== Page 1 ===") && userInput.includes("=== Page 4 ===")
        ? { ...generated, text: "invalid JSON" }
        : { ...generated, text: JSON.stringify(summary) },
    );

    const output = await runSummarize({
      ...input,
      fullText: text,
      sanitizedText: text,
      pageCount: 5,
      jobExecution: { jobId: "job", retryCount: 0 },
    });
    expect(output.ok).toBe(true);
    if (!output.ok) return;
    expect(output.summary.coverage).toMatchObject({
      processedChunks: 3,
      totalChunks: 3,
      sourcePages: [1, 2, 3, 4, 5],
    });
    expect(output.summary.blocks).toContainEqual(
      expect.objectContaining({
        type: "para",
        content: expect.stringContaining("int sampleSize = 100;"),
      }),
    );
    expect(mocks.generate).toHaveBeenCalledTimes(5);
    expect(mocks.audit).toHaveBeenCalledTimes(3);
    expect(output.usage.inputTokens).toBe(500);
    expect(mocks.commit).toHaveBeenCalledOnce();
  });
});

it("never thins body blocks when combining long summaries", async () => {
  const generated = response();
  const summary = JSON.parse(generated.text);
  summary.blocks = Array.from({ length: 50 }, (_, i) => ({
    type: "para",
    content: `구간 핵심 ${i}: ${quote}`,
    sourceQuote: quote,
  }));
  mocks.generate.mockResolvedValue({ ...generated, text: JSON.stringify(summary) });
  const output = await runSummarize(input);
  expect(output.ok).toBe(true);
  if (output.ok) expect(output.summary.blocks.filter((b) => b.type === "para")).toHaveLength(150);
});
