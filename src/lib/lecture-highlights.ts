import {
  activeSegmentIndex,
  type LectureBookmarkT,
  type LectureNotes,
  type TranscriptSegmentT,
} from "@/lib/lecture-recording";

/** A stretch of the lecture worth hearing again. */
export interface LectureHighlight {
  start: number;
  end: number;
  /** What to remember, or the sentence itself. */
  point: string;
  quote: string | null;
  reason: LectureNotes["emphasis"][number]["reason"];
}

const MIN_SECONDS = 20;
const MAX_SECONDS = 60;
/** Students press the button just after the sentence that mattered. */
const PRESS_LAG_SECONDS = 12;
const MAX_HIGHLIGHTS = 15;

/**
 * Professor's emphasis and the student's own marks as playable stretches, snapped to
 * sentence starts. A mark that falls inside another stretch joins it.
 */
export function buildHighlights(input: {
  emphasis: LectureNotes["emphasis"];
  bookmarks: LectureBookmarkT[];
  transcript: TranscriptSegmentT[];
  durationSeconds: number;
}): LectureHighlight[] {
  const { transcript, durationSeconds } = input;
  const stretch = (at: number): { start: number; end: number } => {
    const index = activeSegmentIndex(transcript, at);
    const start =
      index >= 0 && at - transcript[index].start < MAX_SECONDS ? transcript[index].start : at;
    const next = transcript.find((segment) => segment.start >= start + MIN_SECONDS);
    return {
      start,
      end: Math.min(durationSeconds, start + MAX_SECONDS, next?.start ?? start + MAX_SECONDS),
    };
  };
  const all: LectureHighlight[] = [
    ...input.emphasis.map((item) => ({
      ...stretch(item.at),
      point: item.point,
      quote: item.quote,
      reason: item.reason,
    })),
    ...input.bookmarks.map((mark) => {
      const range = stretch(Math.max(0, mark.at - PRESS_LAG_SECONDS));
      const said = transcript[activeSegmentIndex(transcript, mark.at)]?.text;
      return {
        ...range,
        point: mark.note || said || "내가 표시한 곳",
        quote: mark.note && said ? said : null,
        reason: "bookmark" as const,
      };
    }),
  ]
    .filter((item) => item.end - item.start >= 1)
    .sort((a, b) => a.start - b.start);

  const merged: LectureHighlight[] = [];
  for (const item of all) {
    const last = merged.at(-1);
    if (last && item.start < last.end) {
      last.end = Math.max(last.end, item.end);
      // The professor's point says more than a bare mark.
      if (last.reason === "bookmark" && item.reason !== "bookmark") {
        last.point = item.point;
        last.quote = item.quote;
        last.reason = item.reason;
      }
    } else merged.push({ ...item });
  }
  return merged.slice(0, MAX_HIGHLIGHTS);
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
