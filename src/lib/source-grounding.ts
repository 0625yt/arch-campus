/** Locate in the source while keeping original offsets and page boundaries. */
export function createSourceLocator(source: string, mode: "layout" | "exact" = "layout") {
  const positions: number[] = [];
  let compactSource = "";
  if (mode === "layout") {
    for (let offset = 0; offset < source.length; ) {
      const char = String.fromCodePoint(source.codePointAt(offset) ?? 0);
      if (!/[\s\p{P}\p{S}]/u.test(char)) {
        compactSource += char;
        for (let i = 0; i < char.length; i++) positions.push(offset);
      }
      offset += char.length;
    }
  }
  const searchText = mode === "exact" ? source : compactSource;
  const originalOffset = (index: number) => (mode === "exact" ? index : positions[index]);
  const pageMarkers = [
    ...source.matchAll(
      /^(?:=== Page (\d+) ===|\[페이지 (\d+) [^\n]*\]|===== \[자료 \d+\][^\n]*)$/gm,
    ),
  ].map((match) => ({
    offset: match.index,
    page: match[1] || match[2] ? Number(match[1] || match[2]) : null,
  }));

  return (
    quote: string,
    minimumChars = 8,
    contextRadius = 500,
  ): { context: string; page: number | null; quote: string } | null => {
    const searchQuote = mode === "exact" ? quote : quote.replace(/[\s\p{P}\p{S}]/gu, "");
    if (searchQuote.length < minimumChars || (mode === "exact" && !/[\p{L}\p{N}]/u.test(quote)))
      return null;
    const found = searchText.indexOf(searchQuote);
    if (found < 0) return null;
    const index = originalOffset(found);
    const lastOffset = originalOffset(found + searchQuote.length - 1);
    // Layout mappings point at the start of a code point, while exact indexes are UTF-16.
    const contentEnd =
      mode === "exact"
        ? found + searchQuote.length
        : lastOffset + String.fromCodePoint(source.codePointAt(lastOffset) ?? 0).length;
    const punctuation =
      mode === "exact" ? "" : (source.slice(contentEnd).match(/^[\p{P}\p{S}]+/u)?.[0] ?? "");
    const end = contentEnd + punctuation.length;
    const marker = pageMarkers.findLast((item) => item.offset <= index);
    // OCR and native extraction can repeat text within the same physical page.
    // Only repetitions in a different page/material segment make attribution ambiguous.
    let ambiguous = false;
    for (
      let next = searchText.indexOf(searchQuote, found + 1);
      next >= 0;
      next = searchText.indexOf(searchQuote, next + 1)
    ) {
      const otherMarker = pageMarkers.findLast((item) => item.offset <= originalOffset(next));
      if (otherMarker?.offset !== marker?.offset) {
        ambiguous = true;
        break;
      }
    }
    // Longer synthesis answers need more than the citation's immediate sentence.
    // Bound each caller's window so a long source cannot become an unbounded prompt.
    const radius = Math.min(4000, Math.max(0, contextRadius));
    const start = Math.max(0, index - radius);
    const stop = Math.min(source.length, end + radius);
    const lineStart = source.lastIndexOf("\n", start) + 1;
    const nextNewline = source.indexOf("\n", stop);
    const lineEnd = nextNewline < 0 ? source.length : nextNewline;
    return {
      context: source.slice(
        start - lineStart <= 500 ? lineStart : start,
        lineEnd - stop <= 500 ? lineEnd : stop,
      ),
      page: ambiguous ? null : (marker?.page ?? null),
      quote: source.slice(index, end),
    };
  };
}
