import { NoObjectGeneratedError } from "ai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const { generateTextMock, streamTextMock } = vi.hoisted(() => ({
  generateTextMock: vi.fn(),
  streamTextMock: vi.fn(() => ({})),
}));
vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  generateText: generateTextMock,
  streamText: streamTextMock,
}));

import { generate, generateWithFile, MODELS, streamChatReply } from "./claude";

const input = {
  tool: "quiz" as const,
  rulePrompt: "근거로 판단",
  dynamicContext: "문항 생성",
  userInput: "가상 자료",
};
const usage = {
  inputTokens: 100,
  outputTokens: 20,
  totalTokens: 120,
  inputTokenDetails: { noCacheTokens: 100, cacheReadTokens: 0, cacheWriteTokens: 0 },
  outputTokenDetails: { textTokens: 20, reasoningTokens: 0 },
};
describe("native structured generation", () => {
  beforeEach(() => {
    vi.stubEnv("QUIZ_MODEL_VENDOR", "google");
    generateTextMock.mockReset();
    generateTextMock.mockResolvedValue({ text: '{"ok":true}', usage, finishReason: "stop" });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("요청한 schema를 SDK 객체 출력으로 전달한다", async () => {
    const result = await generate({ ...input, responseSchema: z.object({ ok: z.boolean() }) });
    const output = generateTextMock.mock.calls[0][0].output;
    expect(output).toBeDefined();
    expect(await output.responseFormat).toMatchObject({ type: "json", schema: { type: "object" } });
    expect(result.usage).toMatchObject({ inputTokens: 100, outputTokens: 20 });
  });
  it("일반 텍스트 도구는 기존 호출 방식을 유지한다", async () => {
    await generate(input);
    expect(generateTextMock.mock.calls[0][0].output).toBeUndefined();
  });
  it("형식 오류의 원문과 청구 토큰을 보존해 후속 검증에 맡긴다", async () => {
    generateTextMock.mockRejectedValue(
      new NoObjectGeneratedError({
        text: '{"ok":"wrong type"}',
        usage,
        finishReason: "stop",
        response: { id: "synthetic", modelId: "synthetic", timestamp: new Date() },
      }),
    );
    const result = await generate({ ...input, responseSchema: z.object({ ok: z.boolean() }) });
    expect(result).toMatchObject({
      text: '{"ok":"wrong type"}',
      finishReason: "error",
      usage: { inputTokens: 100, outputTokens: 20 },
    });
  });
  it("제공자 인증 실패를 정상 출력으로 둔갑시키지 않는다", async () => {
    generateTextMock.mockRejectedValue(new Error("synthetic provider failure"));
    await expect(generate(input)).rejects.toThrow("synthetic provider failure");
  });
  it("stops PDF extraction on a Gemini billing failure after a single model call", async () => {
    vi.stubEnv("PDF_OCR_MODEL_ID", MODELS.geminiFlashLite);
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "pdf-billing-test");
    generateTextMock.mockRejectedValue(
      Object.assign(new Error("Your prepayment credits are depleted"), { statusCode: 429 }),
    );
    await expect(
      generateWithFile({
        tool: "pdf-ocr",
        rulePrompt: "원문 추출",
        dynamicContext: "",
        fileBytes: new Uint8Array([1]),
        mediaType: "application/pdf",
      }),
    ).rejects.toMatchObject({ name: "ProviderBillingError", issue: "credits" });
    expect(generateTextMock).toHaveBeenCalledOnce();
    expect(generateTextMock.mock.calls[0][0]).toMatchObject({
      model: { modelId: MODELS.geminiFlashLite },
      maxRetries: 0,
    });
  });

  it.each([false, true])(
    "preserves SDK cache usage including invalid output (invalid=%s)",
    async (invalid) => {
      vi.stubEnv("QUIZ_MODEL_ID", "claude-haiku-5-5");
      const cachedUsage = {
        ...usage,
        inputTokenDetails: { noCacheTokens: 20, cacheReadTokens: 60, cacheWriteTokens: 20 },
      };
      if (invalid) {
        generateTextMock.mockRejectedValue(
          new NoObjectGeneratedError({
            text: '{"ok":"invalid"}',
            usage: cachedUsage,
            finishReason: "stop",
            response: { id: "synthetic", modelId: "synthetic", timestamp: new Date() },
          }),
        );
      } else {
        generateTextMock.mockResolvedValue({
          text: '{"ok":true}',
          usage: cachedUsage,
          finishReason: "stop",
        });
      }
      const result = await generate({ ...input, responseSchema: z.object({ ok: z.boolean() }) });
      expect(result.usage).toEqual({
        inputTokens: 100,
        outputTokens: 20,
        cacheReadTokens: 60,
        cacheCreationTokens: 20,
      });
    },
  );

  it("streaming uses the same temperature policy as non-streaming generation", () => {
    vi.stubEnv("CHAT_MODEL_ID", "gemini-3.8-flash");
    streamChatReply({
      rulePrompt: "답변",
      dynamicContext: "",
      materialBlock: "자료",
      history: [],
      userMessage: "질문",
    });
    expect(streamTextMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ temperature: undefined }),
    );
    vi.stubEnv("CHAT_MODEL_ID", "claude-haiku-4-5");
    streamChatReply({
      rulePrompt: "답변",
      dynamicContext: "",
      materialBlock: "자료",
      history: [],
      userMessage: "질문",
    });
    expect(streamTextMock).toHaveBeenLastCalledWith(expect.objectContaining({ temperature: 0.3 }));
  });
  it("sends medium thinking to Gemini 4 Hydrogen", async () => {
    vi.stubEnv("QUIZ_MODEL_ID", MODELS.gemini4Hydrogen);
    generateTextMock.mockResolvedValue({ text: '{"ok":true}', usage, finishReason: "stop" });
    await generate({ ...input, responseSchema: z.object({ ok: z.boolean() }) });
    expect(generateTextMock.mock.lastCall?.[0]).toMatchObject({
      temperature: undefined,
      maxOutputTokens: 4096 + 6144,
      providerOptions: { google: { thinkingConfig: { thinkingLevel: "medium" } } },
    });
  });

  it("omits temperature and sets effort on the Sonnet 5.5 rollback tier", async () => {
    vi.stubEnv("QUIZ_MODEL_VENDOR", "anthropic");
    vi.stubEnv("QUIZ_MODEL", "sonnet");
    generateTextMock.mockResolvedValue({ text: '{"ok":true}', usage, finishReason: "stop" });
    await generate({ ...input, responseSchema: z.object({ ok: z.boolean() }) });
    expect(generateTextMock.mock.lastCall?.[0]).toMatchObject({
      model: { modelId: MODELS.sonnet55 },
      temperature: undefined,
      providerOptions: { anthropic: { effort: "medium" } },
    });
  });

  it("answers material chat on Haiku 5.5 with low effort", () => {
    streamChatReply({
      rulePrompt: "답변",
      dynamicContext: "",
      materialBlock: "자료",
      history: [],
      userMessage: "질문",
    });
    expect(streamTextMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        model: expect.objectContaining({ modelId: MODELS.haiku55 }),
        providerOptions: { anthropic: expect.objectContaining({ effort: "low" }) },
      }),
    );
  });

  it("keeps the configured Anthropic cache settings", async () => {
    vi.stubEnv("QUIZ_MODEL_ID", MODELS.haiku);
    await generate({ ...input, cacheUserInput: true });
    const options = generateTextMock.mock.calls[0][0];
    expect(options.messages[0].content[0].providerOptions).toHaveProperty("anthropic.cacheControl");
    expect(options.messages[0].content[1].providerOptions).toBeUndefined();
  });

  it("surfaces a verification outage after calling only the configured model", async () => {
    vi.stubEnv("SUMMARY_VERIFY_MODEL_ID", MODELS.gemini38Flash);
    generateTextMock.mockRejectedValue(new Error("synthetic provider unavailable"));
    await expect(generate({ ...input, tool: "summary-verify" })).rejects.toThrow(
      "provider unavailable",
    );
    expect(generateTextMock.mock.calls.map(([options]) => options.model.modelId)).toEqual([
      MODELS.gemini38Flash,
    ]);
  });

  it("prevents disabled and oversized calls before reaching any SDK entry point", async () => {
    vi.stubEnv("AI_PAID_CALLS_DISABLED", "1");
    await expect(generate(input)).rejects.toThrow("비활성화");
    await expect(
      generateWithFile({
        tool: "pdf-ocr",
        rulePrompt: "원문",
        dynamicContext: "",
        fileBytes: new Uint8Array([1]),
        mediaType: "application/pdf",
      }),
    ).rejects.toThrow("비활성화");
    expect(() =>
      streamChatReply({
        rulePrompt: "답변",
        dynamicContext: "",
        materialBlock: "자료",
        history: [],
        userMessage: "질문",
      }),
    ).toThrow("비활성화");
    expect(generateTextMock).not.toHaveBeenCalled();
    vi.stubEnv("AI_PAID_CALLS_DISABLED", "");
    vi.stubEnv("AI_MAX_INPUT_TOKENS", "2000");
    await expect(generate({ ...input, userInput: "큰 한국어 자료 ".repeat(1000) })).rejects.toThrow(
      "나누어",
    );
    expect(generateTextMock).not.toHaveBeenCalled();
  });
});
