import { formatClock, type TranscriptSegmentT } from "@/lib/lecture-recording";

/**
 * A lecture's transcript as study material, so questions, review and AI chat work on a class
 * the same way they work on a file. A "page" is a fixed stretch of the recording, which turns
 * any page the AI cites back into a time without a lookup.
 */
export const LECTURE_MATERIAL_MIME = "text/x-lecture-transcript";
const PAGE_SECONDS = 120;

/** Second at which a material page starts. */
export function lecturePageStart(page: number): number {
  return Math.max(0, Math.floor(page) - 1) * PAGE_SECONDS;
}

export function lectureMaterialText(segments: TranscriptSegmentT[]): {
  fullText: string;
  pageCount: number;
} {
  const pages = new Map<number, string[]>();
  for (const segment of segments) {
    const page = Math.floor(segment.start / PAGE_SECONDS) + 1;
    // A spoken line that looks like a page mark must not start a page.
    const text = segment.text.replace(/={3,}/g, "=");
    pages.set(page, [...(pages.get(page) ?? []), text]);
  }
  const ordered = [...pages].sort(([a], [b]) => a - b);
  return {
    fullText: ordered
      // The AI gets the clock written out, because it miscounts when it has to work it out.
      .map(([page, lines]) => {
        const from = lecturePageStart(page);
        const until = Math.min(from + PAGE_SECONDS, Math.max(from, segments.at(-1)?.start ?? 0));
        return `=== Page ${page} ===\n[수업 ${formatClock(from)}~${formatClock(until)}]\n${lines.join("\n")}`;
      })
      .join("\n\n"),
    pageCount: ordered.at(-1)?.[0] ?? 0,
  };
}

/** Whether this text was made by `lectureMaterialText`. */
export function isLectureText(fullText: string): boolean {
  return /^=== Page \d+ ===\n\[수업 /.test(fullText);
}

const compact = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** When a quoted sentence was said; the start of its page when the words are not found. */
export function quoteTime(
  segments: TranscriptSegmentT[],
  quote: string,
  page: number | null,
): number {
  const from = page === null ? 0 : lecturePageStart(page);
  const until = page === null ? Number.POSITIVE_INFINITY : from + PAGE_SECONDS;
  const target = compact(quote).slice(0, 24);
  const nearby = segments.filter((segment) => segment.start >= from && segment.start < until);
  if (target.length >= 6) {
    let joined = "";
    const starts = nearby.map((segment) => {
      const at = joined.length;
      joined += compact(segment.text);
      return at;
    });
    const found = joined.indexOf(target);
    if (found >= 0) return nearby[starts.findLastIndex((at) => at <= found)].start;
  }
  return nearby[0]?.start ?? from;
}
