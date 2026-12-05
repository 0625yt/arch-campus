import { beforeEach, expect, it, vi } from "vitest";

const generate = vi.hoisted(() => vi.fn());
vi.mock("@/lib/claude", async (original) => ({
  ...(await original<typeof import("@/lib/claude")>()),
  generate,
}));

import type { SummarizeOutputT } from "@/lib/schemas";
import { auditSummary } from "./summary-audit";

const source =
  "효과 크기는 차이나 관련성의 규모를 나타낸다. 통계적 유의성과 실용적 중요성은 다르다.";
const summary = {
  leadSentence: "통계적 유의성을 정리하는 요약입니다.",
  blocks: Array.from({ length: 5 }, () => ({ type: "h2", content: "핵심 내용" })),
  keywords: ["효과", "유의성", "중요성"],
  reviewSpots: [{ title: "핵심 확인", why: "자료의 주요 개념을 다시 확인하세요." }],
  watermark: "원문과 함께 확인하는 학습 자료입니다.",
} as SummarizeOutputT;
beforeEach(() => {
  generate.mockReset();
  generate.mockResolvedValue({
    modelId: "gemini-3.5-flash-lite",
    usage: { inputTokens: 100, outputTokens: 20, cacheReadTokens: 0, cacheCreationTokens: 0 },
    text: JSON.stringify({
      faithful: true,
      complete: true,
      issues: [],
      additions: [{ content: source, sourceQuote: "source-1" }],
    }),
  });
});
it("adds missing definitions using a validated source quote", async () => {
  const result = await auditSummary({ summary, source: `=== Page 2 ===\n${source}` });
  expect(result.summary?.blocks.at(-1)).toMatchObject({
    content: source,
    sourceQuote: expect.stringContaining(source),
    sourcePage: 2,
  });
});
it("does not publish contradictions or an incomplete audit", async () => {
  generate.mockResolvedValueOnce({
    modelId: "gemini-3.5-flash-lite",
    usage: { inputTokens: 100, outputTokens: 20, cacheReadTokens: 0, cacheCreationTokens: 0 },
    text: JSON.stringify({ faithful: false, complete: true, issues: ["반대 의미"], additions: [] }),
  });
  expect((await auditSummary({ summary, source })).summary).toBeNull();
});
it("rejects fabricated source IDs on supplemental content", async () => {
  generate.mockResolvedValue({
    modelId: "gemini-3.5-flash-lite",
    usage: { inputTokens: 100, outputTokens: 20, cacheReadTokens: 0, cacheCreationTokens: 0 },
    text: JSON.stringify({
      faithful: true,
      complete: true,
      issues: [],
      additions: [
        {
          content: "원문에 없는 새로운 수치와 설명입니다.",
          sourceQuote: "source-99",
        },
      ],
    }),
  });
  expect((await auditSummary({ summary, source })).summary).toBeNull();
  expect(generate).toHaveBeenCalledTimes(2);
});
it("rechecks grounded additions once and meters both attempts", async () => {
  const response = {
    modelId: "gemini-3.5-flash-lite",
    usage: { inputTokens: 100, outputTokens: 20, cacheReadTokens: 0, cacheCreationTokens: 0 },
  };
  generate.mockResolvedValueOnce({
    ...response,
    text: JSON.stringify({
      faithful: true,
      complete: false,
      issues: ["정의 보충"],
      additions: [{ content: source, sourceQuote: "source-1" }],
    }),
  });
  generate.mockResolvedValueOnce({
    ...response,
    text: JSON.stringify({ faithful: true, complete: true, issues: [], additions: [] }),
  });
  const result = await auditSummary({ summary, source });
  expect(result.summary?.blocks.at(-1)?.type).toBe("para");
  expect(result.usage.inputTokens).toBe(200);
  expect(generate).toHaveBeenCalledTimes(2);
});
it("does not retry an incomplete audit without a grounded repair", async () => {
  generate.mockResolvedValueOnce({
    modelId: "gemini-3.5-flash-lite",
    usage: { inputTokens: 100, outputTokens: 20, cacheReadTokens: 0, cacheCreationTokens: 0 },
    text: JSON.stringify({ faithful: true, complete: false, issues: ["누락"], additions: [] }),
  });
  expect((await auditSummary({ summary, source })).summary).toBeNull();
  expect(generate).toHaveBeenCalledTimes(1);
});

it("retries malformed native additions once, preserving both calls' usage", async () => {
  generate.mockResolvedValueOnce({
    modelId: "gemini-3.8-flash",
    usage: { inputTokens: 200, outputTokens: 50, cacheReadTokens: 0, cacheCreationTokens: 0 },
    finishReason: "error",
    text: JSON.stringify({
      faithful: true,
      complete: true,
      issues: [],
      additions: [{ content: source }],
    }),
  });
  const result = await auditSummary({ summary, source });
  expect(result.summary).not.toBeNull();
  expect(generate).toHaveBeenCalledTimes(2);
  expect(generate.mock.calls[1][0].dynamicContext).toContain("sourceQuote");
  expect(result.usage).toEqual({
    inputTokens: 300,
    outputTokens: 70,
    cacheReadTokens: 0,
    cacheCreationTokens: 0,
  });
  expect(result.costUsd).toBeGreaterThan(0);
});
it("withholds repeated invalid output without a third call or fabricated cells", async () => {
  generate.mockResolvedValue({
    modelId: "gemini-3.8-flash",
    usage: { inputTokens: 200, outputTokens: 50, cacheReadTokens: 0, cacheCreationTokens: 0 },
    finishReason: "error",
    text: '{"faithful":true,"additions":[',
  });
  const result = await auditSummary({ summary, source });
  expect(result.summary).toBeNull();
  expect(generate).toHaveBeenCalledTimes(2);
  expect(result.usage.inputTokens).toBe(400);
  expect(result.usage.outputTokens).toBe(100);
});
