import type { ExamItemT } from "./course-exam";

/** Keep original page markers so every later citation still refers to the PDF page. */
export function selectExamPages(text: string, fromPage: number, toPage: number): string {
  const pages = [...text.matchAll(/^=== Page (\d+) ===\s*$/gm)];
  if (!pages.length)
    throw new Error(
      "이 자료의 페이지 경계를 확인할 수 없어요. 전체 자료를 선택하거나 페이지가 구분된 PDF를 올려주세요.",
    );
  const selected = pages.flatMap((p, i) => {
    const page = Number(p[1]);
    return page >= fromPage && page <= toPage
      ? [text.slice(p.index, pages[i + 1]?.index ?? text.length)]
      : [];
  });
  const present = new Set(pages.map((p) => Number(p[1])));
  for (let p = fromPage; p <= toPage; p++)
    if (!present.has(p)) throw new Error(`${p}쪽의 본문을 확인하지 못했어요.`);
  return selected.join("\n");
}
export function scopedExamSources<T extends { materialId: string; fullText: string }>(
  item: ExamItemT,
  materials: T[],
): T[] {
  return materials
    .filter((m) => item.materialIds.includes(m.materialId))
    .map((m) => {
      const range = item.sourceRanges?.find((r) => r.materialId === m.materialId);
      return range
        ? { ...m, fullText: selectExamPages(m.fullText, range.fromPage, range.toPage) }
        : m;
    });
}
