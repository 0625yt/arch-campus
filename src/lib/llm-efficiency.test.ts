import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  assertAiCallsEnabled,
  assertInputTokenBudget,
  limitOutputTokens,
  recentChatHistory,
  withProviderCooldown,
} from "./llm-efficiency";

let sequence = 0;
beforeEach(() => {
  vi.stubEnv("ANTHROPIC_API_KEY", `fixture-${++sequence}`);
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", `google-${sequence}`);
  vi.stubEnv("AI_PAID_CALLS_DISABLED", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});
it("stops paid calls before any provider work when disabled", async () => {
  vi.stubEnv("AI_PAID_CALLS_DISABLED", "1");
  const call = vi.fn();
  expect(assertAiCallsEnabled).toThrow("비활성화");
  await expect(withProviderCooldown("anthropic", call)).rejects.toThrow("비활성화");
  expect(call).not.toHaveBeenCalled();
});
it("blocks repeated confirmed credit errors, preserves another provider and recovers after cooldown", async () => {
  vi.useFakeTimers();
  const call = vi
    .fn()
    .mockRejectedValueOnce(
      Object.assign(new Error("Your credit balance is too low to access the API"), {
        statusCode: 400,
      }),
    )
    .mockResolvedValue("ok");
  const failure = await withProviderCooldown("anthropic", call).catch((error: unknown) => error);
  // Students see a message about the service; the operator detail stays on the error.
  expect(failure).toMatchObject({
    message: expect.not.stringMatching(/크레딧|충전|Claude|Gemini/u),
    operatorMessage: expect.stringContaining("Claude API 크레딧이 부족"),
  });
  await expect(withProviderCooldown("anthropic", call)).rejects.toMatchObject({
    name: "ProviderBillingError",
    issue: "credits",
  });
  expect(call).toHaveBeenCalledOnce();
  expect(await withProviderCooldown("google", async () => "independent")).toBe("independent");
  await vi.advanceTimersByTimeAsync(61_000);
  expect(await withProviderCooldown("anthropic", call)).toBe("ok");
});
it("reports the Gemini outstanding-balance response as a billing account issue", async () => {
  const call = vi.fn().mockRejectedValue(
    Object.assign(new Error("Request failed"), {
      statusCode: 403,
      data: { error: { message: "Your billing account has an outstanding balance" } },
    }),
  );
  await expect(withProviderCooldown("google", call)).rejects.toMatchObject({
    operatorMessage: expect.stringContaining("Gemini API 결제 계정 문제"),
  });
  await expect(withProviderCooldown("google", call)).rejects.toMatchObject({ issue: "account" });
  expect(call).toHaveBeenCalledOnce();
});
it.each([401, 403])(
  "blocks authentication failures but a replacement credential can recover immediately (%s)",
  async (statusCode) => {
    const call = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error("denied"), { statusCode }))
      .mockResolvedValue("ok");
    await expect(withProviderCooldown("anthropic", call)).rejects.toThrow("denied");
    await expect(withProviderCooldown("anthropic", call)).rejects.toMatchObject({
      retryAfterSec: 300,
    });
    vi.stubEnv("ANTHROPIC_API_KEY", `new-${sequence}`);
    expect(await withProviderCooldown("anthropic", call)).toBe("ok");
  },
);
it.each([
  new Error("credit balance is too low inside invalid generated JSON"),
  Object.assign(new Error("unavailable"), { statusCode: 503 }),
  Object.assign(new Error("Rate limit exceeded"), { statusCode: 429 }),
])("does not classify malformed output or a transient outage as a billing block", async (error) => {
  const call = vi.fn().mockRejectedValueOnce(error).mockResolvedValue("ok");
  await expect(withProviderCooldown("anthropic", call)).rejects.toThrow();
  expect(await withProviderCooldown("anthropic", call)).toBe("ok");
  expect(call).toHaveBeenCalledTimes(2);
});
it("rejects oversized input before sending it instead of truncating it", () => {
  vi.stubEnv("AI_MAX_INPUT_TOKENS", "2000");
  expect(() => assertInputTokenBudget(["짧은 글입니다."])).not.toThrow();
  expect(() => assertInputTokenBudget(["한글 자료와 수식 x² + y² = r². ".repeat(1000)])).toThrow(
    "나누어",
  );
});

it("honors an operator output budget without raising tool-specific limits", () => {
  vi.stubEnv("AI_MAX_OUTPUT_TOKENS", "9000");
  expect(limitOutputTokens(4096)).toBe(4096);
  expect(limitOutputTokens(12_288)).toBe(9000);
  vi.stubEnv("AI_MAX_OUTPUT_TOKENS", "100000");
  expect(limitOutputTokens(100_000)).toBe(32_000);
  vi.stubEnv("AI_MAX_OUTPUT_TOKENS", "invalid");
  expect(limitOutputTokens(32_000)).toBe(32_000);
  expect(() => limitOutputTokens(0)).toThrow(RangeError);
});

it("keeps recent turns in order and skips a reply whose question exceeded the history budget", () => {
  vi.stubEnv("AI_MAX_CHAT_HISTORY_TOKENS", "100");
  const history = [
    { role: "user", content: "이전 질문이 길어요. ".repeat(100) },
    { role: "assistant", content: "이전 답변" },
    { role: "user", content: "새 질문" },
    { role: "assistant", content: "새 답변" },
  ] as const;
  expect(recentChatHistory([...history])).toEqual(history.slice(2));
});
