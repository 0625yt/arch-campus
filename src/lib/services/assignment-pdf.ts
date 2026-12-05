import "server-only";
import { extractText, getDocumentProxy } from "unpdf";
import { parseDocument } from "@/lib/parsers";
import { sanitizeDocumentForPrompt } from "@/lib/sanitize";

export async function extractAssignmentPdf(input: {
  ownerId: string;
  bytes: Uint8Array;
  filename: string;
  allowOcr: () => Promise<Response | null>;
}) {
  try {
    const pdf = await getDocumentProxy(input.bytes.slice());
    try {
      const native = await extractText(pdf, { mergePages: false });
      // Retain actual PDF page numbers and avoid OCR when every page has a text layer.
      if (native.text.every((page) => page.trim().length >= 40)) {
        return {
          ok: true as const,
          text: sanitizeDocumentForPrompt(
            native.text.map((page, index) => `=== Page ${index + 1} ===\n${page}`).join("\n\n"),
          ),
          pageCount: native.totalPages,
          needsReview: false,
        };
      }
    } finally {
      await pdf.loadingTask.destroy();
    }
  } catch {
    // The common parser also handles image-only and malformed text layers.
  }

  const blocked = await input.allowOcr();
  if (blocked) return { ok: false as const, response: blocked };
  const parsed = await parseDocument({ ...input, mimeType: "application/pdf" });
  if (/\[unreadable\]|\(빈 페이지\)/i.test(parsed.text)) {
    return {
      ok: true as const,
      text: parsed.sanitizedText,
      pageCount: parsed.pageCount,
      needsReview: true,
    };
  }
  return {
    ok: true as const,
    text: parsed.sanitizedText,
    pageCount: parsed.pageCount,
    needsReview: Boolean(parsed.warnings?.length),
  };
}
