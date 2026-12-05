import { PDFDocument } from "pdf-lib";
import { beforeEach, describe, expect, it, vi } from "vitest";

const parse = vi.hoisted(() => vi.fn());
vi.mock("@/lib/parsers", () => ({ parseDocument: parse }));

import { mergeAsText, mergePdfs } from "./merge-files";

beforeEach(() => {
  parse.mockReset();
  parse.mockResolvedValue({
    text: "CSS의 선택자",
    sanitizedText: "CSS의 선택자",
    source: "pdf",
    warnings: [],
  });
});
async function pdf(name: string, count: number) {
  const document = await PDFDocument.create();
  for (let i = 0; i < count; i++) document.addPage();
  return { filename: name, mimeType: "application/pdf", bytes: await document.save() };
}
describe("merged upload preservation", () => {
  it("preserves every page and the merged PDF bytes", async () => {
    const merged = await mergePdfs([await pdf("first.pdf", 2), await pdf("second.pdf", 3)]);
    expect((await PDFDocument.load(merged.mergedPdfBytes!)).getPageCount()).toBe(5);
    expect(merged.pageCount).toBe(5);
  });
  it("does not silently omit a corrupt selected file", async () => {
    await expect(
      mergePdfs([
        await pdf("valid.pdf", 1),
        { filename: "broken.pdf", mimeType: "application/pdf", bytes: new Uint8Array([1]) },
      ]),
    ).rejects.toThrow("broken.pdf");
    expect(parse).not.toHaveBeenCalled();
  });
  it("does not turn a failed OCR into successful learning content", async () => {
    parse.mockRejectedValueOnce(new Error("OCR unavailable"));
    await expect(mergePdfs([await pdf("scan.pdf", 1)])).rejects.toThrow("OCR unavailable");
  });
  it("preserves text sources in selection order", async () => {
    parse.mockResolvedValueOnce({ text: "CSS", sanitizedText: "CSS", source: "txt", warnings: [] });
    parse.mockResolvedValueOnce({
      text: "HTML",
      sanitizedText: "HTML",
      source: "txt",
      warnings: [],
    });
    const merged = await mergeAsText([
      { filename: "first.txt", mimeType: "text/plain", bytes: new Uint8Array([1]) },
      { filename: "second.txt", mimeType: "text/plain", bytes: new Uint8Array([2]) },
    ]);
    expect(merged.text.indexOf("CSS")).toBeLessThan(merged.text.indexOf("HTML"));
  });
  it("fails a merge containing unreadable content rather than omitting the source", async () => {
    parse.mockResolvedValueOnce({ text: "", sanitizedText: "", source: "txt", warnings: [] });
    await expect(
      mergeAsText([{ filename: "empty.txt", mimeType: "text/plain", bytes: new Uint8Array([1]) }]),
    ).rejects.toThrow("empty.txt");
  });
});
