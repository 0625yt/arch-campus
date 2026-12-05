import { expect, it } from "vitest";
import { summarySourceSegments } from "./summary-source-segments";

it("preserves every source character and Unicode boundary within the quote limit", () => {
  const source = `=== Page 1 ===\n${"가나다😀\n".repeat(150)}=== Page 2 ===\n${"짧은 내용 ".repeat(100)}`;
  const r = summarySourceSegments(source);
  expect(r.segments.map((s) => s.text).join("")).toBe(source);
  const secondPage = r.segments.find((s) => s.text.includes("=== Page 2 ==="));
  expect(secondPage?.text.startsWith("=== Page 2 ===")).toBe(true);
  expect(r.segments.every((s) => s.text.length <= 400 && !/[\uD800-\uDBFF]$/u.test(s.text))).toBe(
    true,
  );
});
it("resolves only references from the current source and keeps literal legacy citations", () => {
  const r = summarySourceSegments("객관적으로 이해하고 왜곡된 생각을 반성해야 한다.");
  expect(r.resolve([{ sourceQuote: "source-1" }])[0].sourceQuote).toBe(r.segments[0].text);
  expect(r.resolve([{ sourceQuote: "기존 인용" }])[0].sourceQuote).toBe("기존 인용");
  expect(() => r.resolve([{ sourceQuote: "source-99" }])).toThrow("허용된 원문 구간");
});
it("attaches a tiny page-number tail to preceding context without crossing a page", () => {
  const source = `${"가".repeat(300)}\n103`;
  const r = summarySourceSegments(source);
  expect(r.segments).toHaveLength(1);
  expect(r.segments[0].text).toBe(source);
});
