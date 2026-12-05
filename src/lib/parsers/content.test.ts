import { describe, expect, it } from "vitest";
import { assertDocumentContent } from "./content";

describe("upload content validation", () => {
  it.each([
    "",
    "   ",
    "=== Page 1 ===\n",
    "=== Page 1 ===\n[unreadable]",
    "=== Page 1 ===\n(빈 페이지)",
    "=== Page 1 ===\n[unreadable: 페이지 추출 실패]\n=== Page 2 ===\nCSS",
  ])("rejects missing content: %j", (text) => {
    expect(() => assertDocumentContent({ text, source: "pdf" })).toThrow("본문");
  });
  it("rejects metadata placeholders", () => {
    expect(() => assertDocumentContent({ text: "파일명: 강의.hwp", source: "rejected" })).toThrow();
  });
  it.each(["pdf", "docx", "pptx", "xlsx", "txt", "image"] as const)(
    "accepts readable %s content",
    (source) => {
      expect(() =>
        assertDocumentContent({ text: "CSS 선택자는 HTML 요소를 선택한다.", source }),
      ).not.toThrow();
    },
  );
});
