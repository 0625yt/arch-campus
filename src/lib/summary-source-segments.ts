import { SummaryCitationError } from "./summary-grounding";

/** Stable references let the server copy source text without model transcription errors. */
export function summarySourceSegments(source: string) {
  const segments: Array<{ id: string; text: string }> = [];
  const pageStarts = [...source.matchAll(/^=== Page \d+ ===$/gm)].map((m) => m.index);
  let offset = 0;
  while (offset < source.length) {
    let end = Math.min(offset + 300, source.length);
    const pageBreak = pageStarts.find((index) => index > offset && index < end);
    // Prefer whole lines; never split a Unicode surrogate pair.
    const newline = source.lastIndexOf("\n", end - 1);
    if (pageBreak !== undefined) end = pageBreak;
    else if (newline >= offset + 80) end = newline + 1;
    if (end < source.length && /[\uD800-\uDBFF]/u.test(source[end - 1])) end--;
    const text = source.slice(offset, end);
    const previous = segments.at(-1);
    if (
      previous &&
      !pageStarts.includes(offset) &&
      text.replace(/[\s\p{P}\p{S}]/gu, "").length < 8 &&
      previous.text.length + text.length <= 400
    )
      previous.text += text;
    else segments.push({ id: `source-${segments.length + 1}`, text });
    offset = end;
  }
  const quotes = new Map(segments.map((s) => [s.id, s.text]));
  return {
    segments,
    resolve<B extends { sourceQuote?: string | null }>(blocks: B[]): B[] {
      return blocks.map((block) => {
        const reference = block.sourceQuote?.trim().match(/^\[?(source-\d+)\]?$/u)?.[1];
        if (!reference) return block;
        const quote = quotes.get(reference);
        if (!quote) throw new SummaryCitationError("허용된 원문 구간을 확인하지 못했어요.");
        return { ...block, sourceQuote: quote };
      });
    },
  };
}
export const SUMMARY_SOURCE_REFERENCE_RULE =
  "입력 source는 원문을 순서대로 나눈 {id,text} 구간이다. source 전체를 자료로 사용하며, sourceQuote에는 해당 블록의 내용을 뒷받침하는 구간 id(예: source-3)를 그대로 쓴다. 서버가 그 구간의 원문을 연결하므로 인용 문장을 다시 쓰거나 교정하지 않는다. 존재하지 않는 id를 만들거나 관련 없는 구간을 인용하지 않는다. source-N은 내부 참조 번호이므로 sourceQuote에서만 사용하고, 학생이 보는 내용·제목·복습 안내에는 노출하지 않는다.";
