import { type ParsedDocument, ParserRejectedError } from "./types";

/** Failure labels and page headers must never be treated as learning material. */
export function hasUnreadablePdfPages(text: string): boolean {
  return /\[unreadable:\s*페이지 (?:추출 실패|내용을 추출하지 못함)\]/i.test(text);
}

export function assertDocumentContent(document: Pick<ParsedDocument, "text" | "source">): void {
  const content = document.text
    .replace(/^=== Page \d+ ===$/gm, "")
    .replace(/\[unreadable[^\]]*\]/gi, "")
    .replace(/\(빈 페이지\)/g, "")
    .trim();
  if (document.source === "rejected" || !content || hasUnreadablePdfPages(document.text)) {
    throw new ParserRejectedError(
      "자료 본문을 읽지 못했어요. 원본은 보관되어 있어요. 잠시 후 다시 시도하거나 PDF·텍스트 파일로 변환해 올려주세요.",
      "extraction-failed",
    );
  }
}
