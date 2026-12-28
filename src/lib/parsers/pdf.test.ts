import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getDocumentProxy, extractText, generateWithFile } = vi.hoisted(() => ({
  getDocumentProxy: vi.fn(),
  extractText: vi.fn(),
  generateWithFile: vi.fn(),
}));

vi.mock("unpdf", () => ({ getDocumentProxy, extractText }));
const ocrModel = vi.hoisted(() => ({ id: "gemini-3.5-flash-lite" }));
vi.mock("../claude", () => ({
  generateWithFile,
  getModelIdFor: () => ocrModel.id,
  getModelVendor: (id: string) => (id.includes("gemini") ? "google" : "anthropic"),
  MODELS: {
    haiku: "claude-haiku-4-5",
    haiku55: "claude-haiku-5-5",
    geminiFlashLite: "gemini-3.5-flash-lite",
  },
}));

import { ProviderBillingError } from "../llm-efficiency";
import {
  acceptLocalTranscript,
  LocalTranscriptRejectedError,
  nativeTextCovered,
  parsePdf,
} from "./pdf";
import { ExtractionUsageError } from "./types";

const destroy = vi.fn();
beforeEach(() => {
  getDocumentProxy.mockResolvedValue({ loadingTask: { destroy } });
});

describe("parsePdf", () => {
  const previousGoogleKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;

  afterEach(() => {
    getDocumentProxy.mockReset();
    extractText.mockReset();
    generateWithFile.mockReset();
    if (previousGoogleKey === undefined) delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    else process.env.GOOGLE_GENERATIVE_AI_API_KEY = previousGoogleKey;
  });

  it("keeps an independent byte copy for OCR when pdfjs detaches its input", async () => {
    process.env.GOOGLE_GENERATIVE_AI_API_KEY = "test-key";
    getDocumentProxy.mockImplementation(async (received: Uint8Array) => {
      structuredClone(received.buffer, { transfer: [received.buffer] });
      return { loadingTask: { destroy } };
    });
    extractText.mockResolvedValue({ text: ["unpdf text"], totalPages: 1 });
    generateWithFile.mockImplementation(async ({ fileBytes }: { fileBytes: Uint8Array }) => {
      expect(fileBytes.byteLength).toBe(6);
      return {
        text: "=== Page 1 ===\nOCR text that is longer than the fallback text",
        modelId: "gemini-test",
        usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheCreationTokens: 0 },
      };
    });

    const bytes = new Uint8Array([1, 2, 3, 4, 5, 6]);
    const parsed = await parsePdf({ bytes, filename: "시간표.pdf", mimeType: "application/pdf" });

    expect(generateWithFile).toHaveBeenCalledOnce();
    expect(parsed.text).toContain("OCR text");
    expect(bytes.byteLength).toBe(6);
  });

  it("preserves native facts missing from a longer OCR response", async () => {
    process.env.GOOGLE_GENERATIVE_AI_API_KEY = "test-key";
    extractText.mockResolvedValue({ text: ["Threshold must be exactly 0.017."], totalPages: 1 });
    generateWithFile.mockResolvedValue({
      text: "=== Page 1 ===\nA long diagram description with many details that omits the numeric condition.",
      finishReason: "stop",
    });
    const parsed = await parsePdf({ bytes: new Uint8Array([1]), filename: "facts.pdf" });
    expect(parsed.text).toContain("Threshold must be exactly 0.017.");
    expect(parsed.text).toContain("A long diagram description");
  });

  it("uses native content when the OCR provider is unavailable", async () => {
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "test");
    extractText.mockResolvedValue({ text: ["CSS selectors match HTML elements."], totalPages: 1 });
    generateWithFile.mockRejectedValue(new Error("provider unavailable"));
    const parsed = await parsePdf({ bytes: new Uint8Array([1]), filename: "css.pdf" });
    expect(parsed.text).toContain("CSS selectors");
    expect(parsed.warnings.join(" ")).toContain("대체");
    expect(destroy).toHaveBeenCalled();
    vi.unstubAllEnvs();
  });

  it("surfaces billing failures even if native PDF text is available", async () => {
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "test");
    extractText.mockResolvedValue({ text: ["Readable native page"], totalPages: 1 });
    generateWithFile.mockRejectedValue(new ProviderBillingError("google", "credits"));
    try {
      await expect(
        parsePdf({ bytes: new Uint8Array([1]), filename: "billing.pdf" }),
      ).rejects.toMatchObject({
        operatorMessage: expect.stringContaining("Gemini API 크레딧이 부족"),
      });
      expect(generateWithFile).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  describe("with Haiku as the OCR model", () => {
    beforeEach(() => {
      ocrModel.id = "claude-haiku-5-5";
      vi.stubEnv("ANTHROPIC_API_KEY", "test");
    });
    afterEach(() => {
      ocrModel.id = "gemini-3.5-flash-lite";
      vi.unstubAllEnvs();
    });
    const ok = (text: string, modelId: string) => ({
      text,
      modelId,
      finishReason: "stop",
      usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheCreationTokens: 0 },
    });

    it("reads with Haiku at low effort and no fallback when it succeeds", async () => {
      extractText.mockResolvedValue({ text: ["점화식"], totalPages: 1 });
      generateWithFile.mockResolvedValue(
        ok("=== Page 1 ===\n점화식 a_n = 2a_{n-1}", "claude-haiku-5-5"),
      );
      const parsed = await parsePdf({ bytes: new Uint8Array([1]), filename: "haiku.pdf" });
      expect(generateWithFile).toHaveBeenCalledOnce();
      expect(generateWithFile.mock.calls[0][0]).toMatchObject({
        modelId: "claude-haiku-5-5",
        effort: "low",
      });
      expect(parsed.text).toContain("a_n = 2a_{n-1}");
    });

    it.each([
      ["an error", () => Promise.reject(new Error("overloaded"))],
      ["an empty answer", () => Promise.resolve(ok("  ", "claude-haiku-5-5"))],
      [
        "a refusal",
        () =>
          Promise.resolve({
            ...ok("=== Page 1 ===\n부분", "claude-haiku-5-5"),
            finishReason: "content-filter",
          }),
      ],
      [
        "an exhausted balance",
        () => Promise.reject(new ProviderBillingError("anthropic", "credits")),
      ],
    ])("reads the same pages with Gemini after %s", async (_label, firstCall) => {
      extractText.mockResolvedValue({ text: ["점화식"], totalPages: 1 });
      generateWithFile
        .mockImplementationOnce(firstCall)
        .mockResolvedValueOnce(ok("=== Page 1 ===\n제미나이 점화식", "gemini-3.5-flash-lite"));
      const parsed = await parsePdf({ bytes: new Uint8Array([1]), filename: "fallback.pdf" });
      expect(generateWithFile.mock.calls.map(([input]) => input.modelId)).toEqual([
        "claude-haiku-5-5",
        "gemini-3.5-flash-lite",
      ]);
      expect(parsed.text).toContain("제미나이 점화식");
    });
  });

  it("rejects a scan when OCR fails instead of sending page-failure labels to AI", async () => {
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "test");
    extractText.mockResolvedValue({ text: ["", ""], totalPages: 2 });
    generateWithFile.mockRejectedValue(new Error("provider unavailable"));
    await expect(
      parsePdf({ bytes: new Uint8Array([1]), filename: "scan.pdf" }),
    ).rejects.toMatchObject({
      reason: "extraction-failed",
    });
    vi.unstubAllEnvs();
  });

  it("does not mistake page markers for complete extraction", async () => {
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "test");
    extractText.mockResolvedValue({ text: [""], totalPages: 1 });
    generateWithFile.mockResolvedValue({ text: "=== Page 1 ===\npartial", finishReason: "length" });
    await expect(
      parsePdf({ bytes: new Uint8Array([1]), filename: "scan.pdf" }),
    ).rejects.toMatchObject({
      reason: "extraction-failed",
    });
    vi.unstubAllEnvs();
  });

  it("releases the PDF worker when text extraction throws", async () => {
    vi.stubEnv("PDF_OCR_VENDOR", "off");
    extractText.mockRejectedValue(new Error("corrupt PDF"));
    await expect(
      parsePdf({ bytes: new Uint8Array([1]), filename: "corrupt.pdf" }),
    ).rejects.toThrow();
    expect(destroy).toHaveBeenCalled();
    vi.unstubAllEnvs();
  });
});

it("keeps all 100 absolute page numbers across locally numbered OCR chunks", async () => {
  const { PDFDocument } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  for (let i = 0; i < 100; i++) pdf.addPage();
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "test");
  vi.stubEnv("PDF_OCR_VENDOR", "google");
  getDocumentProxy.mockResolvedValue({ loadingTask: { destroy } });
  extractText.mockResolvedValue({
    text: Array.from({ length: 100 }, (_, i) => `Plain page ${i + 1}`),
    totalPages: 100,
  });
  let start = 0;
  let active = 0;
  let peak = 0;
  generateWithFile.mockImplementation(async ({ fileBytes }: { fileBytes: Uint8Array }) => {
    const chunk = await PDFDocument.load(fileBytes);
    const length = chunk.getPageCount();
    const originalStart = start;
    start += length;
    active += 1;
    peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, originalStart === 0 ? 25 : 5));
    const text = Array.from(
      { length },
      (_, i) =>
        `=== Page ${i + 1} ===\nOCR contents from original source page ${originalStart + i + 1}`,
    ).join("\n\n");
    active -= 1;
    return { text, finishReason: "stop" };
  });
  try {
    const output = await parsePdf({
      bytes: await pdf.save(),
      filename: "100.pdf",
      mimeType: "application/pdf",
    });
    expect([...output.text.matchAll(/^=== Page (\d+) ===$/gm)].map((m) => Number(m[1]))).toEqual(
      Array.from({ length: 100 }, (_, i) => i + 1),
    );
    expect(output.text).toContain("OCR contents from original source page 100");
    expect(generateWithFile).toHaveBeenCalledTimes(25);
    expect(peak).toBe(3);
  } finally {
    vi.unstubAllEnvs();
    generateWithFile.mockReset();
  }
});

it("limits scan chunks to two pages and six simultaneous requests", async () => {
  const { PDFDocument } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  for (let i = 0; i < 13; i++) pdf.addPage();
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "test");
  vi.stubEnv("PDF_OCR_VENDOR", "google");
  extractText.mockResolvedValue({ text: Array(13).fill(""), totalPages: 13 });
  const sizes: number[] = [];
  let active = 0;
  let peak = 0;
  generateWithFile.mockImplementation(async ({ fileBytes }: { fileBytes: Uint8Array }) => {
    const pages = (await PDFDocument.load(fileBytes)).getPageCount();
    sizes.push(pages);
    peak = Math.max(peak, ++active);
    await new Promise((resolve) => setTimeout(resolve, 20));
    active--;
    return {
      text: Array.from({ length: pages }, (_, i) => `=== Page ${i + 1} ===\nScanned text`).join(
        "\n\n",
      ),
      finishReason: "stop",
    };
  });

  try {
    const parsed = await parsePdf({ bytes: await pdf.save(), filename: "scan.pdf" });
    expect(sizes).toEqual([2, 2, 2, 2, 2, 2, 1]);
    expect(peak).toBe(6);
    expect(
      [...parsed.text.matchAll(/^=== Page (\d+) ===$/gm)].map((match) => Number(match[1])),
    ).toEqual(Array.from({ length: 13 }, (_, i) => i + 1));
  } finally {
    vi.unstubAllEnvs();
    generateWithFile.mockReset();
  }
});

it("aborts slow OCR before the host timeout rather than leaving jobs pending", async () => {
  vi.useFakeTimers();
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "test");
  extractText.mockResolvedValue({ text: [""], totalPages: 1 });
  let extractionSignal: AbortSignal | undefined;
  generateWithFile.mockImplementation(({ abortSignal }: { abortSignal: AbortSignal }) => {
    extractionSignal = abortSignal;
    return new Promise(() => {});
  });
  try {
    const parsing = parsePdf({ bytes: new Uint8Array([1]), filename: "slow.pdf" });
    const rejected = expect(parsing).rejects.toMatchObject({
      reason: "extraction-failed",
      message: expect.stringContaining("나누어"),
    });
    await vi.advanceTimersByTimeAsync(260_000);
    await rejected;
    expect(extractionSignal?.aborted).toBe(true);
  } finally {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  }
});

it("meters a discarded OCR response and stops on an accounting failure", async () => {
  generateWithFile.mockReset();
  const { ExtractionUsageError } = await import("./types");
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "test");
  extractText.mockResolvedValue({ text: ["Native fallback content is readable."], totalPages: 1 });
  const response = { text: "=== Page 1 ===\npartial output", finishReason: "length" };
  generateWithFile.mockResolvedValue(response);
  const onUsage = vi.fn().mockRejectedValue(new ExtractionUsageError("metering failed"));
  try {
    await expect(
      parsePdf({ bytes: new Uint8Array([1]), filename: "meter.pdf", onUsage }),
    ).rejects.toThrow("metering failed");
    expect(onUsage).toHaveBeenCalledWith(response);
    expect(generateWithFile).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllEnvs();
    generateWithFile.mockReset();
  }
});

describe("acceptLocalTranscript", () => {
  it("accepts every page in order and drops a preamble", () => {
    const result = acceptLocalTranscript(
      "Here is the text.\r\n=== Page 1 ===\nIntro\n=== Page 2 ===\n(빈 페이지)\n",
      2,
    );
    expect(result).toEqual({
      ok: true,
      text: "=== Page 1 ===\nIntro\n\n=== Page 2 ===\n(빈 페이지)\n",
    });
  });

  it.each([
    ["a missing page", "=== Page 1 ===\nA", 2],
    ["pages out of order", "=== Page 2 ===\nB\n=== Page 1 ===\nA", 2],
    ["an empty page", "=== Page 1 ===\n\n=== Page 2 ===\nB", 2],
    ["an unreadable marker", "=== Page 1 ===\n[unreadable: 페이지 추출 실패]", 1],
    ["a marker the model wrote itself", "=== Page 1 ===\nA [unreadable]", 1],
    ["an unknown page count", "=== Page 1 ===\nA", 0],
    ["key material", "=== Page 1 ===\n-----BEGIN OPENSSH PRIVATE KEY-----\nabc", 1],
  ])("rejects %s", (_label, text, pages) => {
    expect(acceptLocalTranscript(text, pages).ok).toBe(false);
  });
});

describe("parsePdf with a desktop transcript", () => {
  afterEach(() => {
    extractText.mockReset();
    generateWithFile.mockReset();
    vi.unstubAllEnvs();
  });

  it("uses a complete transcript without calling server OCR", async () => {
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "test");
    extractText.mockResolvedValue({ text: ["Native one", "Native two"], totalPages: 2 });
    const parsed = await parsePdf({
      bytes: new Uint8Array([1]),
      filename: "lecture.pdf",
      localTranscript: "=== Page 1 ===\nNative one and a figure\n=== Page 2 ===\nNative two",
    });
    expect(generateWithFile).not.toHaveBeenCalled();
    expect(parsed.text).toContain("Native one and a figure");
    expect(parsed.pageCount).toBe(2);
  });

  it("keeps native text the transcript left out", async () => {
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "test");
    extractText.mockResolvedValue({ text: ["Threshold is 0.017."], totalPages: 1 });
    const parsed = await parsePdf({
      bytes: new Uint8Array([1]),
      filename: "facts.pdf",
      localTranscript: "=== Page 1 ===\nA figure of a curve.",
    });
    expect(generateWithFile).not.toHaveBeenCalled();
    expect(parsed.text).toContain("Threshold is 0.017.");
  });

  it("refuses a transcript that misses a page, before any server OCR", async () => {
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "test");
    extractText.mockResolvedValue({ text: ["One", "Two"], totalPages: 2 });
    await expect(
      parsePdf({
        bytes: new Uint8Array([1]),
        filename: "lecture.pdf",
        localTranscript: "=== Page 1 ===\nOnly one",
      }),
    ).rejects.toBeInstanceOf(LocalTranscriptRejectedError);
    expect(generateWithFile).not.toHaveBeenCalled();
  });
});

describe("nativeTextCovered", () => {
  const body =
    "점화식 a_n = 2a_{n-1} 의 일반항을 구한다. 초기값 a_0 = 1 이면 a_n = 2^n 이고 " +
    "귀납법으로 증명한다. 특성방정식 r = 2 의 해를 이용하면 일반항을 바로 얻는다. " +
    "동차 선형 점화식은 특성근이 서로 다를 때 각 근의 거듭제곱의 선형결합으로 표현된다.";
  const plain = `이산수학 3주차\n${body}\n- 12 -`;
  it("needs the whole native text for server OCR", () => {
    expect(nativeTextCovered(body, plain, false)).toBe(false);
    expect(nativeTextCovered(plain, plain, false)).toBe(true);
  });
  it("accepts a local transcript that drops a running header and page number", () => {
    expect(nativeTextCovered(body, plain, true)).toBe(true);
  });
  it("still appends native text when a local transcript misses real content", () => {
    expect(nativeTextCovered(body.slice(0, 60), plain, true)).toBe(false);
  });
  it("keeps the native text when it has only single characters to compare", () => {
    expect(nativeTextCovered("x = 2", "x = 1", true)).toBe(false);
    expect(nativeTextCovered("x=1", "x = 1", true)).toBe(true);
  });
});

describe("parsePdf re-reads pages the model marked [unreadable]", () => {
  const usage = { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheCreationTokens: 0 };
  const reply = (text: string) => ({ text, finishReason: "stop", usage });
  async function twoPagePdf() {
    const { PDFDocument } = await import("pdf-lib");
    const pdf = await PDFDocument.create();
    pdf.addPage();
    pdf.addPage();
    return pdf.save();
  }
  beforeEach(() => {
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "test");
    vi.stubEnv("ANTHROPIC_API_KEY", "test");
    extractText.mockResolvedValue({ text: ["", ""], totalPages: 2 });
  });
  afterEach(() => {
    generateWithFile.mockReset();
    extractText.mockReset();
    vi.unstubAllEnvs();
  });

  it("re-reads only the marked page and leaves no marker", async () => {
    generateWithFile
      .mockResolvedValueOnce(
        reply("=== Page 1 ===\n함수 합성 g∘f [unreadable]\n\n=== Page 2 ===\n관계 R"),
      )
      .mockResolvedValueOnce(reply("=== Page 1 ===\n함수 합성 g∘f (1)=x"));
    const parsed = await parsePdf({ bytes: await twoPagePdf(), filename: "book.pdf" });
    expect(generateWithFile).toHaveBeenCalledTimes(2);
    expect(generateWithFile.mock.calls[1][0].userText).toContain("1페이지 전체");
    expect(parsed.text).not.toMatch(/\[unreadable\]/);
    expect(parsed.text).toContain("=== Page 1 ===\n함수 합성 g∘f (1)=x");
    expect(parsed.text).toContain("=== Page 2 ===\n관계 R");
    expect(parsed.warnings.join(" ")).not.toContain("알아볼 수 없는");
  });

  it("tries Haiku after two marked re-reads, then warns if the mark stays", async () => {
    generateWithFile
      .mockResolvedValueOnce(reply("=== Page 1 ===\nA\n\n=== Page 2 ===\nB [unreadable]"))
      .mockResolvedValueOnce(reply("=== Page 1 ===\nB [unreadable]"))
      .mockResolvedValueOnce(reply("=== Page 1 ===\nB [unreadable]"))
      .mockResolvedValueOnce(reply("B [unreadable]"));
    const parsed = await parsePdf({ bytes: await twoPagePdf(), filename: "book.pdf" });
    expect(generateWithFile.mock.calls.slice(1).map(([i]) => i.modelId)).toEqual([
      "gemini-3.5-flash-lite",
      "gemini-3.5-flash-lite",
      "claude-haiku-5-5",
    ]);
    expect(parsed.text).toContain("B [unreadable]");
    expect(parsed.warnings.join(" ")).toContain("2쪽에 알아볼 수 없는 글자 표시가");
  });

  it("leaves a page alone when the document itself prints [unreadable]", async () => {
    extractText.mockResolvedValue({ text: ["", "log line: [unreadable] token"], totalPages: 2 });
    generateWithFile.mockResolvedValueOnce(
      reply("=== Page 1 ===\nA\n\n=== Page 2 ===\nlog line: [unreadable] token"),
    );
    const parsed = await parsePdf({ bytes: await twoPagePdf(), filename: "book.pdf" });
    expect(generateWithFile).toHaveBeenCalledOnce();
    expect(parsed.warnings.join(" ")).not.toContain("알아볼 수 없는");
  });

  it("keeps the first read when a re-read is much shorter", async () => {
    const long = "정의 1.1 함수 f: A→B는 A의 각 원소에 B의 원소 하나를 대응시킨다.";
    generateWithFile
      .mockResolvedValueOnce(reply(`=== Page 1 ===\nA\n\n=== Page 2 ===\n${long} [unreadable]`))
      .mockResolvedValue(reply("=== Page 1 ===\n정의 1.1"));
    const parsed = await parsePdf({ bytes: await twoPagePdf(), filename: "book.pdf" });
    expect(parsed.text).toContain(long);
    expect(parsed.warnings.join(" ")).toContain("2쪽에 알아볼 수 없는 글자 표시가");
  });

  it("skips a vendor with a spent balance and keeps the first read", async () => {
    generateWithFile
      .mockResolvedValueOnce(reply("=== Page 1 ===\nA [unreadable]\n\n=== Page 2 ===\nB"))
      .mockRejectedValueOnce(new ProviderBillingError("google", "credits"))
      .mockResolvedValueOnce(reply("A [unreadable]"));
    const parsed = await parsePdf({ bytes: await twoPagePdf(), filename: "book.pdf" });
    expect(generateWithFile.mock.calls.slice(1).map(([i]) => i.modelId)).toEqual([
      "gemini-3.5-flash-lite",
      "claude-haiku-5-5",
    ]);
    expect(parsed.text).toContain("A [unreadable]");
    expect(parsed.text).toContain("=== Page 2 ===\nB");
  });

  it("stops the file when a re-read's cost cannot be recorded", async () => {
    generateWithFile
      .mockResolvedValueOnce(reply("=== Page 1 ===\nA [unreadable]\n\n=== Page 2 ===\nB"))
      .mockResolvedValueOnce(reply("=== Page 1 ===\nA"));
    const onUsage = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new ExtractionUsageError("기록 실패"));
    await expect(
      parsePdf({ bytes: await twoPagePdf(), filename: "book.pdf", onUsage }),
    ).rejects.toBeInstanceOf(ExtractionUsageError);
  });

  it("skips Haiku when there is no Anthropic key", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    generateWithFile
      .mockResolvedValueOnce(reply("=== Page 1 ===\nA [unreadable]\n\n=== Page 2 ===\nB"))
      .mockResolvedValue(reply("=== Page 1 ===\nA [unreadable]"));
    await parsePdf({ bytes: await twoPagePdf(), filename: "book.pdf" });
    expect(generateWithFile).toHaveBeenCalledTimes(3);
  });

  it("accepts a Haiku page that omits the page header", async () => {
    generateWithFile
      .mockResolvedValueOnce(reply("=== Page 1 ===\nA\n\n=== Page 2 ===\nB [unreadable]"))
      .mockResolvedValueOnce(reply("=== Page 1 ===\nB [unreadable]"))
      .mockResolvedValueOnce(reply("=== Page 1 ===\nB [unreadable]"))
      .mockResolvedValueOnce(reply("B 전체"));
    const parsed = await parsePdf({ bytes: await twoPagePdf(), filename: "book.pdf" });
    expect(parsed.text).toContain("=== Page 2 ===\nB 전체");
    expect(parsed.warnings.join(" ")).not.toContain("알아볼 수 없는");
  });
});
