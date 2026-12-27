import {
  LECTURE_MAX_SECONDS,
  SEGMENT_MAX_CHARS,
  type TranscriptSegmentT,
} from "@/lib/lecture-recording";

/** One timed word from a dedicated speech-to-text model. */
export interface SttWord {
  text: string;
  /** Seconds from the start of the recording. */
  start: number;
}

/** A segment closes at sentence end once it has this many characters. */
const SENTENCE_MIN_CHARS = 40;
/** Without punctuation, a long pause closes a segment once it has this many characters. */
const PAUSE_MIN_CHARS = 20;
const PAUSE_SECONDS = 1.5;
/** Hard cap so one segment never swallows minutes of speech. */
const SEGMENT_SOFT_MAX_CHARS = 220;

// Korean sentence endings often arrive without punctuation in verbatim mode.
const SENTENCE_END_RE =
  /(?:[.?!。？！…]|(?:니다|습니다|어요|아요|에요|예요|해요|죠|거든요|네요|다))[")\]』」]*$/u;

/**
 * Groups timed words into transcript segments. Timestamps are clamped to be monotonic and
 * within the recording, so one bad offset cannot reorder the transcript.
 */
export function wordsToSegments(words: SttWord[], durationSeconds: number): TranscriptSegmentT[] {
  const limit = Math.min(LECTURE_MAX_SECONDS, Math.max(0, Math.ceil(durationSeconds)));
  const segments: TranscriptSegmentT[] = [];
  let buffer: string[] = [];
  let bufferChars = 0;
  let segmentStart = 0;
  let lastStart = 0;

  const flush = () => {
    const text = buffer.join(" ").replace(/\s+/g, " ").trim().slice(0, SEGMENT_MAX_CHARS);
    if (text) segments.push({ start: Math.floor(segmentStart), text });
    buffer = [];
    bufferChars = 0;
  };

  for (const word of words) {
    const text = word.text.replace(/\s+/g, " ").trim();
    if (!text) continue;
    const at = Math.min(Math.max(Number.isFinite(word.start) ? word.start : 0, lastStart), limit);
    if (buffer.length && at - lastStart >= PAUSE_SECONDS && bufferChars >= PAUSE_MIN_CHARS) {
      flush();
    }
    if (!buffer.length) segmentStart = at;
    buffer.push(text);
    bufferChars += text.length + (buffer.length > 1 ? 1 : 0);
    lastStart = at;
    if (
      (bufferChars >= SENTENCE_MIN_CHARS && SENTENCE_END_RE.test(text)) ||
      bufferChars >= SEGMENT_SOFT_MAX_CHARS
    ) {
      flush();
    }
  }
  flush();
  return segments;
}

/**
 * Used only when the model returns text without word timings: sentences are spread evenly
 * over the recording so links to a moment still land near the right place.
 */
export function textToEvenSegments(text: string, durationSeconds: number): TranscriptSegmentT[] {
  const sentences = text
    .replace(/\s+/g, " ")
    .split(/(?<=[.?!。？！])\s+/u)
    .map((s) => s.trim())
    .filter(Boolean);
  const chunks: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    if (current && current.length + sentence.length + 1 > SEGMENT_SOFT_MAX_CHARS) {
      chunks.push(current);
      current = "";
    }
    current = current ? `${current} ${sentence}` : sentence;
  }
  if (current) chunks.push(current);
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0) || 1;
  const limit = Math.min(LECTURE_MAX_SECONDS, Math.max(0, Math.ceil(durationSeconds)));
  let seen = 0;
  return chunks.map((chunk) => {
    const start = Math.min(limit, Math.floor((seen / total) * limit));
    seen += chunk.length;
    return { start, text: chunk.slice(0, SEGMENT_MAX_CHARS) };
  });
}
