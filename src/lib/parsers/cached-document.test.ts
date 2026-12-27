import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ generate: vi.fn(), usage: vi.fn(), extract: vi.fn() }));
vi.mock("../claude", () => ({
  generateWithFile: mocks.generate,
  getModelIdFor: () => "fixture-ocr",
  getModelVendor: () => "google",
  MODELS: {
    haiku: "fixture-fallback",
    haiku55: "fixture-fallback",
    geminiFlashLite: "fixture-fallback",
  },
}));
vi.mock("./usage", () => ({ recordExtractionUsage: mocks.usage }));
vi.mock("unpdf", () => ({
  getDocumentProxy: async () => ({ loadingTask: { destroy: async () => {} } }),
  extractText: mocks.extract,
}));

import { forgetExtractions } from "./cache";
import { parseDocument } from "./index";

const input = {
  ownerId: "cached-owner-a",
  bytes: new Uint8Array([1, 2, 3, 4]),
  filename: "한글 파일.pdf",
  mimeType: "application/pdf",
};
const output = {
  text: "=== Page 1 ===\n정확하게 읽은 자료의 원문 내용이며 모든 페이지를 보존합니다.",
  usage: { inputTokens: 200, outputTokens: 100, cacheReadTokens: 0, cacheCreationTokens: 0 },
  modelId: "fixture-ocr",
  finishReason: "stop",
};
beforeEach(() => {
  forgetExtractions("cached-owner-a");
  forgetExtractions("cached-owner-b");
  vi.resetAllMocks();
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "fixture");
  vi.stubEnv("PDF_OCR_VENDOR", "google");
  mocks.extract.mockResolvedValue({ text: [""], totalPages: 1 });
  mocks.generate.mockResolvedValue(output);
  mocks.usage.mockResolvedValue(undefined);
});
afterEach(() => vi.unstubAllEnvs());
it("the real parser entry point coalesces OCR and meters only the actual response", async () => {
  const rows = await Promise.all(Array.from({ length: 5 }, () => parseDocument(input)));
  await parseDocument({ ...input, filename: "같은 내용 다른 파일명.pdf" });
  expect(rows.every((r) => r.sanitizedText === rows[0].sanitizedText)).toBe(true);
  expect(mocks.generate).toHaveBeenCalledOnce();
  expect(mocks.usage).toHaveBeenCalledOnce();
  expect(mocks.usage).toHaveBeenCalledWith("cached-owner-a", output);
  await parseDocument({ ...input, ownerId: "cached-owner-b" });
  expect(mocks.generate).toHaveBeenCalledTimes(2);
  expect(mocks.usage).toHaveBeenCalledTimes(2);
});
it("does not retain rejected extraction so a corrected response can succeed later", async () => {
  mocks.generate.mockResolvedValueOnce({
    ...output,
    text: "=== Page 1 ===\n[unreadable: 페이지 추출 실패]",
  });
  await expect(parseDocument(input)).rejects.toThrow();
  expect((await parseDocument(input)).text).toContain("정확하게");
  expect(mocks.generate).toHaveBeenCalledTimes(2);
  // The rejected response was still paid and is still accounted for.
  expect(mocks.usage).toHaveBeenCalledTimes(2);
});
it("reads on the server when a desktop transcript is refused, and reuses that read", async () => {
  mocks.extract.mockResolvedValue({ text: ["", ""], totalPages: 2 });
  mocks.generate.mockResolvedValue({
    ...output,
    text: "=== Page 1 ===\n서버가 읽은 첫 쪽\n=== Page 2 ===\n서버가 읽은 둘째 쪽",
  });
  const refused = { ...input, localTranscript: "=== Page 1 ===\n한 쪽만" };
  expect((await parseDocument(refused)).text).toContain("서버가 읽은 둘째 쪽");
  expect((await parseDocument(refused)).text).not.toContain("한 쪽만");
  expect(mocks.generate).toHaveBeenCalledOnce();
});
