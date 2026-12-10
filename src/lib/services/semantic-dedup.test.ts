import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { embedMany } = vi.hoisted(() => ({ embedMany: vi.fn() }));
vi.mock("ai", async (original) => ({ ...(await original<typeof import("ai")>()), embedMany }));

import { dedupeBySemantics, dedupeBySemanticsCached } from "./semantic-dedup";

const items = [{ text: "첫 번째 학습 목표의 문제" }, { text: "다른 학습 목표의 문제" }];
let sequence = 0;
beforeEach(() => {
  embedMany.mockReset();
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", `embed-fixture-${++sequence}`);
  vi.stubEnv("AI_PAID_CALLS_DISABLED", "");
});
afterEach(() => vi.unstubAllEnvs());
it("the paid-call switch also blocks both direct embedding paths", async () => {
  vi.stubEnv("AI_PAID_CALLS_DISABLED", "1");
  await expect(dedupeBySemantics(items)).rejects.toThrow("비활성화");
  await expect(dedupeBySemanticsCached([], items)).rejects.toThrow("비활성화");
  expect(embedMany).not.toHaveBeenCalled();
});
it("confirmed credit errors stop both embedding paths and surface the reason", async () => {
  embedMany.mockRejectedValue(
    Object.assign(new Error("Your prepayment credits are depleted"), { statusCode: 400 }),
  );
  await expect(dedupeBySemantics(items)).rejects.toMatchObject({
    operatorMessage: expect.stringContaining("Gemini API 크레딧이 부족"),
  });
  await expect(dedupeBySemanticsCached([], items)).rejects.toMatchObject({
    operatorMessage: expect.stringContaining("Gemini API 크레딧이 부족"),
  });
  expect(embedMany).toHaveBeenCalledOnce();
  expect(embedMany.mock.calls[0][0].maxRetries).toBe(0);
});
it("keeps normal semantic comparison active", async () => {
  embedMany.mockResolvedValue({
    embeddings: [
      [1, 0],
      [0, 1],
    ],
  });
  expect((await dedupeBySemantics(items)).kept).toEqual(items);
  expect(embedMany).toHaveBeenCalledOnce();
});
