import { beforeEach, describe, expect, it, vi } from "vitest";

const { generateWithFile } = vi.hoisted(() => ({
  generateWithFile: vi.fn(),
}));

vi.mock("../claude", () => ({ generateWithFile, MODELS: { haiku: "claude-haiku-4-5" } }));

import { parseImage } from "./image";

describe("parseImage", () => {
  beforeEach(() => {
    generateWithFile.mockReset();
  });

  it("uses the configured OCR route instead of a hard-coded provider", async () => {
    generateWithFile.mockResolvedValue({ text: "월요일 데이터구조 10:00" });

    const result = await parseImage({
      filename: "시간표.jpeg",
      mimeType: "image/jpeg",
      bytes: new Uint8Array([1, 2, 3]),
    });

    expect(generateWithFile).toHaveBeenCalledWith(
      expect.objectContaining({ tool: "pdf-ocr", mediaType: "image/jpeg" }),
    );
    expect(result.text).toContain("데이터구조");
  });
  it("rejects truncated OCR instead of silently losing the end of an image", async () => {
    generateWithFile.mockResolvedValue({ text: "잘린 본문", finishReason: "length" });
    await expect(
      parseImage({ filename: "notes.png", bytes: new Uint8Array([1]) }),
    ).rejects.toMatchObject({ reason: "extraction-failed" });
  });
});
