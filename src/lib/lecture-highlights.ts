import {
  activeSegmentIndex,
  type LectureBookmarkT,
  type LectureNotes,
  type TranscriptSegmentT,
} from "@/lib/lecture-recording";

export interface HighlightPoint {
  /** What to remember, or the sentence itself. */
  point: string;
  quote: string | null;
  reason: LectureNotes["emphasis"][number]["reason"];
}

/** A stretch of the lecture worth hearing again, with everything noted about it. */
export interface LectureHighlight {
  start: number;
  end: number;
  points: HighlightPoint[];
}

const MIN_SECONDS = 20;
const MAX_SECONDS = 60;
/** Students press the button just after the sentence that mattered. */
const PRESS_LAG_SECONDS = 12;
/** The notes repeat a mark's own time when they explain it. */
const SAME_MARK_SECONDS = 2;

/**
 * Professor's emphasis and the student's own marks as playable stretches, snapped to
 * sentence starts. A stretch ends where the next one begins, so nothing plays twice and
 * no point is dropped.
 */
export function buildHighlights(input: {
  emphasis: LectureNotes["emphasis"];
  bookmarks: LectureBookmarkT[];
  transcript: TranscriptSegmentT[];
  durationSeconds: number;
}): LectureHighlight[] {
  const { transcript, durationSeconds } = input;
  const startOf = (at: number) => {
    const segment = transcript[activeSegmentIndex(transcript, at)];
    return segment && at - segment.start < MAX_SECONDS ? segment.start : at;
  };
  const explained = input.emphasis.filter((item) => item.reason === "bookmark");
  const found = [
    ...input.emphasis.map((item) => ({
      start: startOf(
        item.reason === "bookmark" ? Math.max(0, item.at - PRESS_LAG_SECONDS) : item.at,
      ),
      point: { point: item.point, quote: item.quote, reason: item.reason },
    })),
    ...input.bookmarks
      .filter((mark) => !explained.some((item) => Math.abs(item.at - mark.at) <= SAME_MARK_SECONDS))
      .map((mark) => {
        const said = transcript[activeSegmentIndex(transcript, mark.at)]?.text;
        return {
          start: startOf(Math.max(0, mark.at - PRESS_LAG_SECONDS)),
          point: {
            point: mark.note || said || "내가 표시한 곳",
            quote: mark.note && said ? said : null,
            reason: "bookmark" as const,
          },
        };
      }),
  ].sort((a, b) => a.start - b.start);

  const stretches = new Map<number, HighlightPoint[]>();
  for (const { start, point } of found) {
    stretches.set(start, [...(stretches.get(start) ?? []), point]);
  }
  const starts = [...stretches.keys()];
  return starts
    .map((start, i) => {
      const next = transcript.find((segment) => segment.start >= start + MIN_SECONDS);
      return {
        start,
        end: Math.min(
          durationSeconds,
          start + MAX_SECONDS,
          next?.start ?? Number.POSITIVE_INFINITY,
          starts[i + 1] ?? Number.POSITIVE_INFINITY,
        ),
        points: stretches.get(start) ?? [],
      };
    })
    .filter((item) => item.end > item.start);
}

/** "2분 30초" for a total length; whole minutes above ten. */
export function spokenLength(seconds: number): string {
  const total = Math.max(1, Math.round(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  if (!minutes) return `${rest}초`;
  if (minutes >= 10 || !rest) return `${Math.round(total / 60)}분`;
  return `${minutes}분 ${rest}초`;
}
