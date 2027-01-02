import { z } from "zod";

export { audioExtension, normalizeAudioMime } from "@/lib/audio-mime";

import { decodeKoreanText } from "@/lib/decode-text";
import { kstDateKey } from "@/lib/kst";
import { BETA_FREE, PLAN_LIMITS, type PlanId } from "@/lib/plans";

/** Supabase free-plan per-file ceiling; the bucket uses the same limit. */
export const LECTURE_MAX_BYTES = 50 * 1024 * 1024;
export const LECTURE_MAX_SECONDS = 4 * 60 * 60;
/** One transcription call covers at most this much audio so the output fits the model limit. */
export const TRANSCRIBE_WINDOW_SECONDS = 90 * 60;
/**
 * Hard stop for paid transcription of one audio file (owner decision 2026-12-18): recording
 * stops here and longer uploads are refused before any API cost.
 */
export const LECTURE_TRANSCRIBE_MAX_SECONDS = 60 * 60;
/** Recorder bitrate: speech stays clear and 75 minutes fit in about 18MB. */
export const RECORDER_BITS_PER_SECOND = 32_000;
export const LECTURE_TITLE_MAX = 120;
export const MAX_LINKED_MATERIALS = 5;
/** 1.6 Mbps covers 16-bit 48 kHz stereo WAV; anything denser is a mislabeled duration. */
export const MAX_BYTES_PER_SECOND = 200_000;

/** Gemini accepts these container types; video/* recordings carry audio only. */
export function geminiAudioMime(mime: string): string {
  if (mime === "video/webm") return "audio/webm";
  if (mime === "video/mp4" || mime === "audio/x-m4a" || mime === "audio/m4a") return "audio/mp4";
  if (mime === "audio/mp3") return "audio/mpeg";
  if (mime === "audio/x-wav") return "audio/wav";
  return mime;
}

export function validateLectureUpload(input: {
  mime: string | null;
  sizeBytes: number;
  durationSeconds: number;
  /**
   * Audio sent for paid transcription is always capped to one window. Only an old in-app
   * draft organised from its free live transcript (no audio upload) may be longer.
   */
  source?: "record" | "upload";
  uploadAudio?: boolean;
}): string | null {
  if (!input.mime) return "녹음 파일 형식을 알 수 없어요. m4a·mp3·webm·wav 파일을 올려 주세요.";
  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0) return "빈 파일이에요.";
  if (input.sizeBytes > LECTURE_MAX_BYTES)
    return "50MB가 넘는 파일은 올릴 수 없어요. 녹음 앱에서 음질을 낮춰 다시 내보내 주세요.";
  if (!Number.isFinite(input.durationSeconds) || input.durationSeconds < 1)
    return "녹음 길이를 확인하지 못했어요.";
  if (input.durationSeconds > LECTURE_MAX_SECONDS) return "4시간이 넘는 녹음은 나눠서 올려 주세요.";
  // Paid transcription stops at one hour per file; longer audio must be split first.
  if (
    (input.source !== "record" || input.uploadAudio !== false) &&
    input.durationSeconds > LECTURE_TRANSCRIBE_MAX_SECONDS
  )
    return "1시간이 넘는 녹음 파일은 나눠서 올려 주세요. 받아쓴 글(txt)은 길어도 괜찮아요.";
  // A declared length far shorter than the file would under-count the monthly minutes.
  if (input.sizeBytes / input.durationSeconds > MAX_BYTES_PER_SECOND)
    return "녹음 길이와 파일 크기가 맞지 않아요. 파일을 다시 선택해 주세요.";
  return null;
}

/** Free monthly transcription minutes. Invalid values fall back to the default. */
export function readLectureMonthlyMinutes(raw = process.env.LECTURE_MONTHLY_MINUTES): number {
  if (!raw?.trim()) return 300;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100_000) return 300;
  return Math.floor(parsed);
}

/**
 * Server transcription minutes per month for an account. During the free beta every account
 * gets LECTURE_MONTHLY_MINUTES; once billing opens (BETA_FREE false), what /plans says.
 */
export function lectureMonthlyMinutesFor(
  plan: PlanId = "free",
  betaFree: boolean = BETA_FREE,
  raw = process.env.LECTURE_MONTHLY_MINUTES,
): number {
  if (!betaFree) return PLAN_LIMITS[plan].lectureMinutes;
  return readLectureMonthlyMinutes(raw);
}

/** 0 deletes the server copy right after transcription (the agreed default). */
export function readAudioRetentionDays(raw = process.env.LECTURE_AUDIO_RETENTION_DAYS): number {
  if (!raw?.trim()) return 0;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 90) return 0;
  return Math.floor(parsed);
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Accepts "MM:SS" or "H:MM:SS"; minutes may exceed 59 ("75:10"). */
export function parseClock(value: string): number | null {
  const parts = value.trim().split(":");
  if (parts.length < 2 || parts.length > 3) return null;
  if (!parts.every((p) => /^\d{1,3}$/.test(p))) return null;
  const nums = parts.map(Number);
  if (nums.length === 2) {
    const [m, s] = nums;
    return s < 60 ? m * 60 + s : null;
  }
  const [h, m, s] = nums;
  return m < 60 && s < 60 ? h * 3600 + m * 60 + s : null;
}

export interface TranscribeWindow {
  start: number;
  end: number;
}

export function transcribeWindows(durationSeconds: number): TranscribeWindow[] {
  const windows: TranscribeWindow[] = [];
  const total = Math.max(1, Math.ceil(durationSeconds));
  for (let start = 0; start < total; start += TRANSCRIBE_WINDOW_SECONDS) {
    windows.push({ start, end: Math.min(total, start + TRANSCRIBE_WINDOW_SECONDS) });
  }
  return windows;
}

export const TranscriptSegment = z.object({
  start: z.number().int().min(0).max(LECTURE_MAX_SECONDS),
  text: z.string().min(1).max(2000),
});
export type TranscriptSegmentT = z.infer<typeof TranscriptSegment>;

const LINE_RE = /^\[? ?(\d{1,3}(?::\d{1,2}(?!\d)){1,2}) ?\]? ?[-–:]? ?(.+)$/u;

/**
 * Parses "[MM:SS] text" lines from the transcription model.
 * Timestamps are absolute; lines outside the window (with slack) are dropped
 * so overlapping windows never duplicate speech.
 */
export function parseTranscriptLines(raw: string, window: TranscribeWindow): TranscriptSegmentT[] {
  const segments: TranscriptSegmentT[] = [];
  let last = window.start;
  for (const line of raw.split(/\r?\n/)) {
    // Whitespace is collapsed first so the single optional spaces in LINE_RE stay linear.
    const match = LINE_RE.exec(line.replace(/\s+/g, " ").trim());
    if (!match) continue;
    let at = parseClock(match[1]);
    const text = match[2]
      .replace(/^\]?\s*/u, "")
      .trim()
      .slice(0, 2000);
    if (at === null || !text || text === "...") continue;
    // Some responses restart at 00:00 for a later window; shift them into place.
    if (window.start > 0 && at < window.start - 5 && at + window.start <= window.end + 5) {
      at += window.start;
    }
    if (at < window.start - 5 || at > window.end + 5) continue;
    // One bad timestamp must not drag later lines with it: drop lines that jump back.
    if (at < last - 30) continue;
    at = Math.min(Math.max(at, last, window.start), window.end);
    last = at;
    segments.push({ start: at, text });
  }
  return segments;
}

/**
 * The sentence being spoken at `time`; -1 before the first one. The small lead keeps the
 * tapped sentence lit when a seek lands a fraction of a second early.
 */
export function activeSegmentIndex(segments: TranscriptSegmentT[], time: number): number {
  let low = 0;
  let high = segments.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (segments[middle].start <= time + 0.3) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}

export function mergeTranscripts(parts: TranscriptSegmentT[][]): TranscriptSegmentT[] {
  return parts
    .flat()
    .sort((a, b) => a.start - b.start)
    .filter((seg, i, all) => i === 0 || seg.text !== all[i - 1].text);
}

export const LectureBookmark = z.object({
  at: z.number().min(0).max(LECTURE_MAX_SECONDS),
  kind: z.enum(["important", "memo"]),
  note: z.string().trim().max(300).default(""),
});
export type LectureBookmarkT = z.infer<typeof LectureBookmark>;
export const LectureBookmarks = z.array(LectureBookmark).max(200);

const EMPHASIS_RE =
  /(시험[^.?!\n]{0,10}?(?:나와|나오|나온|나옵|낼|내요|냅니다|낸다|출제)|시험\s*범위|중요(?:해|합니다|한|하다|하니)|꼭\s*(?:알|기억|외우|보|나|챙기)|외워|기억해|별표|밑줄|핵심|포인트|강조|다시\s*(?:말|한\s*번)|자주\s*나|출제)/u;

export interface EmphasisCandidate {
  at: number;
  quote: string;
  source: "speech" | "bookmark";
  note?: string;
}

/** Cheap pre-pass so the model and the fallback both see explicit emphasis cues. */
export function findEmphasisCandidates(
  segments: TranscriptSegmentT[],
  bookmarks: LectureBookmarkT[],
  limit = 40,
): EmphasisCandidate[] {
  const fromSpeech: EmphasisCandidate[] = segments
    .filter((seg) => EMPHASIS_RE.test(seg.text))
    .map((seg) => ({ at: seg.start, quote: seg.text.slice(0, 240), source: "speech" as const }));
  const fromBookmarks: EmphasisCandidate[] = bookmarks.map((mark) => {
    const near = nearestSegment(segments, mark.at);
    return {
      at: Math.floor(mark.at),
      quote: near?.text.slice(0, 240) ?? "",
      source: "bookmark" as const,
      note: mark.note || undefined,
    };
  });
  return [...fromBookmarks, ...fromSpeech].slice(0, limit).sort((a, b) => a.at - b.at);
}

export function nearestSegment(
  segments: TranscriptSegmentT[],
  at: number,
): TranscriptSegmentT | undefined {
  let found: TranscriptSegmentT | undefined;
  for (const seg of segments) {
    if (seg.start > at) break;
    found = seg;
  }
  return found ?? segments[0];
}

const SECTION_TAG = /<\/?\s*(?:transcript|materials?|emphasis_hints)\b[^>]*>/giu;

/** Speech or slides containing our section tags must not close a prompt section. */
export function stripSectionTags(text: string): string {
  return text.replace(SECTION_TAG, " ");
}

const PROMPT_MAX_CHARS = 120_000;

function promptLine(seg: TranscriptSegmentT): string {
  return `[${formatClock(seg.start)}] ${stripSectionTags(seg.text)}`;
}

export function transcriptToPrompt(
  segments: TranscriptSegmentT[],
  maxChars = PROMPT_MAX_CHARS,
): string {
  const lines: string[] = [];
  let used = 0;
  for (const seg of segments) {
    const line = promptLine(seg);
    if (used + line.length > maxChars) {
      lines.push("[…이후 생략…]");
      break;
    }
    lines.push(line);
    used += line.length + 1;
  }
  return lines.join("\n");
}

/** Cuts a long transcript into parts that each fit one organizing call, so nothing is left out. */
export function splitTranscript(
  segments: TranscriptSegmentT[],
  maxChars = PROMPT_MAX_CHARS,
): TranscriptSegmentT[][] {
  const sizes = segments.map((seg) => promptLine(seg).length + 1);
  const total = sizes.reduce((sum, size) => sum + size, 0);
  if (total <= maxChars) return [segments];
  // Even parts: a short leftover at the end would get as much of the notes as a full part.
  const target = total / Math.ceil(total / (maxChars * 0.95));
  const parts: TranscriptSegmentT[][] = [[]];
  let used = 0;
  for (const [i, seg] of segments.entries()) {
    const current = parts[parts.length - 1];
    if (current.length && used + sizes[i] / 2 > target * parts.length) parts.push([seg]);
    else current.push(seg);
    used += sizes[i];
  }
  return parts;
}

export interface MaterialPage {
  page: number;
  text: string;
}

/** Splits parser output ("=== Page N ===") into pages; text without markers is page 1. */
export function splitMaterialPages(fullText: string | null | undefined): MaterialPage[] {
  if (!fullText?.trim()) return [];
  const pages: MaterialPage[] = [];
  const re = /^=== Page (\d+) ===\s*$/gmu;
  const marks = [...fullText.matchAll(re)];
  if (marks.length === 0) return [{ page: 1, text: fullText.trim() }];
  for (const [i, mark] of marks.entries()) {
    const from = (mark.index ?? 0) + mark[0].length;
    const to = i + 1 < marks.length ? (marks[i + 1].index ?? fullText.length) : fullText.length;
    const text = fullText.slice(from, to).trim();
    if (text && !/^\[unreadable:/u.test(text)) pages.push({ page: Number(mark[1]), text });
  }
  return pages;
}

const STOPWORDS = new Set([
  "그리고",
  "그래서",
  "그러면",
  "이렇게",
  "저렇게",
  "여러분",
  "우리가",
  "이제",
  "그냥",
  "근데",
  "이거",
  "저거",
  "그거",
  "있는",
  "없는",
  "하는",
  "되는",
  "합니다",
  "있습니다",
  "the",
  "and",
  "for",
  "that",
  "this",
  "with",
]);

export function keywordsOf(text: string): Set<string> {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [];
  return new Set(words.filter((w) => !STOPWORDS.has(w)).map((w) => w.slice(0, 12)));
}

export interface MaterialCandidate {
  id: string;
  title: string;
  fullText: string | null;
  uploadedAt?: string;
}

/** Ranks the course's materials by vocabulary overlap with the lecture. */
export function rankMaterialsForLecture(
  transcript: string,
  materials: MaterialCandidate[],
  limit = 3,
): MaterialCandidate[] {
  const lecture = keywordsOf(transcript);
  if (lecture.size === 0) return [];
  return materials
    .map((material) => {
      const words = keywordsOf(`${material.title}\n${material.fullText ?? ""}`);
      let hits = 0;
      for (const word of words) if (lecture.has(word)) hits += 1;
      return { material, score: words.size ? hits / Math.sqrt(words.size) : 0 };
    })
    .filter((row) => row.score > 0.5)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((row) => row.material);
}

/** Builds the material block with page markers; each material gets an equal share. */
export function materialsToPrompt(materials: MaterialCandidate[], maxChars = 60_000): string {
  if (materials.length === 0) return "(연결할 강의자료 없음)";
  const share = Math.floor(maxChars / materials.length);
  return materials
    .map((material, i) => {
      let body = "";
      for (const page of splitMaterialPages(material.fullText)) {
        const chunk = `[p.${page.page}] ${stripSectionTags(page.text).replace(/\s+/g, " ")}\n`;
        if (body.length + chunk.length > share) {
          body += "[…이후 페이지 생략…]\n";
          break;
        }
        body += chunk;
      }
      const title = stripSectionTags(material.title).replace(/["<>]/g, "'");
      return `<material key="M${i + 1}" title="${title}">\n${body}</material>`;
    })
    .join("\n");
}

const Seconds = z.number().int().min(0).max(LECTURE_MAX_SECONDS);

const MaterialRef = z.object({
  material: z.string().regex(/^M\d$/),
  page: z.number().int().min(1),
});
const NoteItems = {
  summary: z.string().min(1).max(300),
  keyConcepts: z.object({
    term: z.string().min(1).max(80),
    explanation: z.string().min(1).max(400),
    at: Seconds,
  }),
  sections: z.object({
    title: z.string().min(1).max(100),
    start: Seconds,
    summary: z.string().min(1).max(600),
    materialRefs: z.array(MaterialRef).max(6),
    coverage: z.enum(["in-material", "partly", "not-in-material"]),
  }),
  emphasis: z.object({
    at: Seconds,
    quote: z.string().min(1).max(300),
    reason: z.enum(["exam", "explicit", "repeated", "bookmark"]),
    point: z.string().min(1).max(300),
  }),
  beyondMaterial: z.object({
    at: Seconds,
    quote: z.string().min(1).max(300),
    point: z.string().min(1).max(300),
  }),
  reviewQuestions: z.object({ question: z.string().min(1).max(200), at: Seconds }),
  announcements: z.object({
    at: Seconds,
    quote: z.string().min(1).max(300),
    kind: z.enum(["exam", "assignment", "presentation", "etc"]),
    title: z.string().min(1).max(120),
    /** YYYY-MM-DD, or empty when the date was not said clearly. */
    date: z.string().max(10),
    /** HH:MM, or empty when only the day was said. */
    time: z.string().max(5).default(""),
    /** Place, range, length: what a student writes next to the date. */
    detail: z.string().max(200).default(""),
  }),
};
/** How many of each fit in one lecture's notes. An 85-minute class has about 20 concepts. */
const NOTE_LIMITS = {
  summary: 5,
  keyConcepts: 30,
  sections: 40,
  emphasis: 20,
  beyondMaterial: 15,
  reviewQuestions: 8,
  announcements: 8,
} satisfies Record<keyof typeof NoteItems, number>;

export const LectureNotesModel = z.object({
  summary: z.array(NoteItems.summary).min(1).max(NOTE_LIMITS.summary),
  keyConcepts: z.array(NoteItems.keyConcepts).max(NOTE_LIMITS.keyConcepts),
  sections: z.array(NoteItems.sections).max(NOTE_LIMITS.sections),
  emphasis: z.array(NoteItems.emphasis).max(NOTE_LIMITS.emphasis),
  beyondMaterial: z.array(NoteItems.beyondMaterial).max(NOTE_LIMITS.beyondMaterial),
  reviewQuestions: z.array(NoteItems.reviewQuestions).max(NOTE_LIMITS.reviewQuestions),
  announcements: z.array(NoteItems.announcements).max(NOTE_LIMITS.announcements).default([]),
});
export type LectureNotesModelT = z.infer<typeof LectureNotesModel>;

export interface LinkedMaterialView {
  key: string;
  id: string;
  title: string;
  pageCount: number;
}

export type LectureAnnouncement = LectureNotesModelT["announcements"][number];

export interface LectureNotes extends Omit<LectureNotesModelT, "announcements"> {
  /** Missing on notes made before 2026-12-28. */
  announcements?: LectureAnnouncement[];
  materials: LinkedMaterialView[];
  droppedItems: number;
  generatedAt: string;
}

/** Keeps a spread over the whole class rather than only its beginning. */
function thinOut<T>(items: T[], max: number): T[] {
  if (items.length <= max) return items;
  return Array.from({ length: max }, (_, i) => items[Math.floor((i * items.length) / max)]);
}

/** One usable item, with text that is only too long cut to fit, or null. */
function readNoteItem(schema: z.ZodType, item: unknown): unknown {
  const value =
    item && typeof item === "object"
      ? Object.fromEntries(
          Object.entries(item).map(([key, field]) => [
            key,
            key === "materialRefs" && Array.isArray(field)
              ? field.filter((ref) => MaterialRef.safeParse(ref).success).slice(0, 6)
              : typeof field === "number"
                ? Math.floor(field)
                : field,
          ]),
        )
      : item;
  const first = schema.safeParse(value);
  if (first.success) return first.data;
  let cut = value;
  for (const issue of first.error.issues) {
    if (issue.code !== "too_big" || issue.origin !== "string") return null;
    const max = Number(issue.maximum);
    const [key] = issue.path;
    if (key === undefined) cut = String(cut).slice(0, max);
    else {
      const fields = cut as Record<PropertyKey, unknown>;
      fields[key] = String(fields[key]).slice(0, max);
    }
  }
  const second = schema.safeParse(cut);
  return second.success ? second.data : null;
}

/**
 * Reads the model's answer item by item: one concept too many, or one bad item, must not
 * throw away the notes of a whole class. Throws only when there is nothing to show.
 */
export function readLectureNotes(answer: unknown): LectureNotesModelT {
  const lists = answer && typeof answer === "object" ? (answer as Record<string, unknown>) : {};
  const read = Object.fromEntries(
    Object.entries(NoteItems).map(([key, schema]) => {
      const list = lists[key];
      const items = Array.isArray(list)
        ? list.map((item) => readNoteItem(schema, item)).filter((item) => item !== null)
        : [];
      return [key, thinOut(items, NOTE_LIMITS[key as keyof typeof NOTE_LIMITS])];
    }),
  );
  return LectureNotesModel.parse(read);
}

function normalizeForMatch(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

/**
 * A quote counts only when it appears in the transcript within two minutes of its
 * timestamp. Partial matches use the leading 12 characters so light rephrasing
 * of filler words does not throw away a correct point.
 */
export function quoteMatchesTranscript(
  quote: string,
  at: number,
  segments: TranscriptSegmentT[],
): boolean {
  const target = normalizeForMatch(quote);
  if (target.length < 4) return false;
  const nearby = normalizeForMatch(
    segments
      .filter((seg) => seg.start >= at - 120 && seg.start <= at + 120)
      .map((seg) => seg.text)
      .join(" "),
  );
  if (nearby.includes(target)) return true;
  return target.length >= 12 && nearby.includes(target.slice(0, 12));
}

/** A date said in class lies between that day and about a semester later; anything else is a guess. */
function plausibleDate(date: string, recordedAt?: string): string {
  if (!recordedAt || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return "";
  const day = Date.parse(`${date}T00:00:00+09:00`);
  const from = Date.parse(`${kstDateKey(recordedAt)}T00:00:00+09:00`);
  if (!Number.isFinite(day) || kstDateKey(day) !== date) return "";
  return day >= from && day <= from + 200 * 24 * 60 * 60 * 1000 ? date : "";
}

/** Numbers and exam names that tell two notices apart, such as "과제 2" and "과제 3". */
function noticeMarks(title: string): string[] {
  const named = title
    // A range or a day describes the notice; it does not name it.
    .replace(/\d+\s*[~-]\s*\d+\s*(?:장|쪽|주차?|과|단원)?/g, " ")
    .replace(/\d+\s*(?:장|쪽|주차?|과|단원|월|일|시|분)/g, " ");
  return named.match(/\d+|중간|기말|퀴즈|쪽지/g) ?? [];
}

/** What is left of an exam title without the words any exam notice can have: "실습 시험" → "실습". */
function examSubject(title: string): string {
  return title
    .replace(/\d+\s*(?:[~-]\s*\d+\s*)?(?:장|쪽|주차?|과|단원|월|일|시|분|차)?/g, "")
    .replace(
      /중간|기말|시험|고사|범위|일정|날짜|시간|장소|안내|공지|까지|부터|[월화수목금토일]요일/g,
      "",
    )
    .replace(/[^\p{L}]/gu, "")
    .toLowerCase();
}

/** Two exams on one day, such as "이론 시험" at 9:00 and "실습 시험" at 14:00. */
function areDifferentExams(a: LectureAnnouncement, b: LectureAnnouncement): boolean {
  if (a.date && a.date === b.date && a.time && b.time && a.time !== b.time) return true;
  const [subjectA, subjectB] = [examSubject(a.title), examSubject(b.title)];
  return (
    subjectA !== "" &&
    subjectB !== "" &&
    !subjectA.includes(subjectB) &&
    !subjectB.includes(subjectA)
  );
}

/** Seconds within which an undated remark still belongs to the dated notice beside it. */
const NOTICE_NEAR_SECONDS = 180;

function isSameNotice(a: LectureAnnouncement, b: LectureAnnouncement): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "exam" && areDifferentExams(a, b)) return false;
  const [markA, markB] = [noticeMarks(a.title), noticeMarks(b.title)];
  const within = (part: string[], whole: string[]) => part.every((mark) => whole.includes(mark));
  if (!within(markA, markB) && !within(markB, markA)) return false;
  const [nameA, nameB] = [a.title, b.title].map((title) =>
    title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""),
  );
  if (a.date && b.date) return a.date === b.date && (nameA === nameB || a.kind === "exam");
  if (nameA === nameB) return true;
  // Being close in time is not enough: a make-up class often follows a cancelled one.
  const alike =
    a.kind === "exam" ||
    nameA.includes(nameB) ||
    nameB.includes(nameA) ||
    (markA.length > 0 && markA.join() === markB.join());
  return alike && Math.abs(a.at - b.at) <= NOTICE_NEAR_SECONDS;
}

/** One entry per exam or assignment: the AI sometimes lists its date and its scope separately. */
export function joinNotices(items: LectureAnnouncement[]): LectureAnnouncement[] {
  const joined: LectureAnnouncement[] = [];
  // Dated notices first, so an undated remark joins the one that says when.
  for (const item of [...items].sort((a, b) => Number(!a.date) - Number(!b.date) || a.at - b.at)) {
    const same = joined.find((other) => isSameNotice(other, item));
    if (!same) joined.push({ ...item });
    else {
      same.time ||= item.time;
      same.detail ||= item.detail;
    }
  }
  return joined.sort((a, b) => a.at - b.at);
}

/** Drops anything the transcript or the linked materials cannot back up. */
export function groundLectureNotes(
  model: LectureNotesModelT,
  ctx: {
    segments: TranscriptSegmentT[];
    durationSeconds: number;
    materials: LinkedMaterialView[];
    recordedAt?: string;
    now?: Date;
  },
): LectureNotes {
  const maxAt = Math.ceil(ctx.durationSeconds);
  const pageLimit = new Map(ctx.materials.map((m) => [m.key, m.pageCount]));
  let dropped = 0;
  const inRange = (at: number) => at <= maxAt;
  const keep = <T>(items: T[], ok: (item: T) => boolean): T[] =>
    items.filter((item) => {
      const pass = ok(item);
      if (!pass) dropped += 1;
      return pass;
    });

  const sections = keep(model.sections, (s) => inRange(s.start))
    .sort((a, b) => a.start - b.start)
    .map((section) => {
      const refs = section.materialRefs.filter((ref) => {
        const limit = pageLimit.get(ref.material);
        return limit !== undefined && ref.page <= Math.max(1, limit);
      });
      dropped += section.materialRefs.length - refs.length;
      const coverage: typeof section.coverage =
        refs.length === 0 && section.coverage !== "not-in-material"
          ? "not-in-material"
          : section.coverage;
      return { ...section, materialRefs: refs, coverage };
    });

  return {
    summary: model.summary,
    keyConcepts: keep(model.keyConcepts, (c) => inRange(c.at)),
    sections,
    emphasis: keep(
      model.emphasis,
      (e) => inRange(e.at) && quoteMatchesTranscript(e.quote, e.at, ctx.segments),
    ).sort((a, b) => a.at - b.at),
    beyondMaterial: keep(
      model.beyondMaterial,
      (b) => inRange(b.at) && quoteMatchesTranscript(b.quote, b.at, ctx.segments),
    ).sort((a, b) => a.at - b.at),
    reviewQuestions: keep(model.reviewQuestions, (q) => inRange(q.at)),
    announcements: joinNotices(
      keep(
        model.announcements,
        (a) => inRange(a.at) && quoteMatchesTranscript(a.quote, a.at, ctx.segments),
      ).map((a) => ({
        ...a,
        date: plausibleDate(a.date, ctx.recordedAt),
        time: /^([01]\d|2[0-3]):[0-5]\d$/.test(a.time) ? a.time : "",
      })),
    ),
    materials: ctx.materials,
    droppedItems: dropped,
    generatedAt: (ctx.now ?? new Date()).toISOString(),
  };
}

/** Takes items from every list in turn until `max`, and keeps them in list order. */
function takeFairly<T>(lists: T[][], max: number): T[] {
  const counts = lists.map(() => 0);
  let left = Math.min(
    max,
    lists.reduce((sum, list) => sum + list.length, 0),
  );
  while (left > 0) {
    for (const [i, list] of lists.entries()) {
      if (left > 0 && counts[i] < list.length) {
        counts[i] += 1;
        left -= 1;
      }
    }
  }
  return lists.flatMap((list, i) => list.slice(0, counts[i]));
}

/** Joins the notes of consecutive transcript parts into one set, within the usual limits. */
export function mergeLectureNotes(parts: LectureNotes[]): LectureNotes {
  if (parts.length === 1) return parts[0];
  const terms = new Set<string>();
  const concepts = parts.map((part) =>
    part.keyConcepts.filter((concept) => {
      // Symbols stay: "C++" and "C#" are different concepts.
      const key = concept.term.normalize("NFC").toLowerCase().replace(/\s+/g, "");
      if (terms.has(key)) return false;
      terms.add(key);
      return true;
    }),
  );
  return {
    ...parts[0],
    summary: takeFairly(
      parts.map((part) => part.summary),
      NOTE_LIMITS.summary,
    ),
    keyConcepts: takeFairly(concepts, NOTE_LIMITS.keyConcepts),
    sections: takeFairly(
      parts.map((part) => part.sections),
      NOTE_LIMITS.sections,
    ),
    emphasis: takeFairly(
      parts.map((part) => part.emphasis),
      NOTE_LIMITS.emphasis,
    ),
    beyondMaterial: takeFairly(
      parts.map((part) => part.beyondMaterial),
      NOTE_LIMITS.beyondMaterial,
    ),
    reviewQuestions: takeFairly(
      parts.map((part) => part.reviewQuestions),
      NOTE_LIMITS.reviewQuestions,
    ),
    // Over the limit, a notice with a day matters more than one without.
    announcements: joinNotices(parts.flatMap((part) => part.announcements ?? []))
      .sort((a, b) => Number(!a.date) - Number(!b.date))
      .slice(0, NOTE_LIMITS.announcements)
      .sort((a, b) => a.at - b.at),
    droppedItems: parts.reduce((sum, part) => sum + part.droppedItems, 0),
  };
}

/** Used when organizing fails: transcript-only notes from explicit cues and bookmarks. */
export function fallbackLectureNotes(
  segments: TranscriptSegmentT[],
  bookmarks: LectureBookmarkT[],
  now = new Date(),
): LectureNotes {
  const emphasis = findEmphasisCandidates(segments, bookmarks, 20)
    .filter((c) => c.quote)
    .map((c) => ({
      at: c.at,
      quote: c.quote,
      reason: c.source === "bookmark" ? ("bookmark" as const) : ("explicit" as const),
      point: c.note || c.quote,
    }));
  return {
    summary: ["자동 정리를 완료하지 못했어요. 받아쓰기와 강조 표시만 먼저 보여 드려요."],
    keyConcepts: [],
    sections: [],
    emphasis,
    beyondMaterial: [],
    reviewQuestions: [],
    announcements: [],
    materials: [],
    droppedItems: 0,
    generatedAt: now.toISOString(),
  };
}

/** KST month start, matching the AI budget window. */
export function kstMonthStartIso(now = new Date()): string {
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return new Date(
    Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), 1) - 9 * 60 * 60 * 1000,
  ).toISOString();
}

/** Audio input is billed per second (32 tokens/s) at the audio rate. */
export function audioInputTokens(durationSeconds: number): number {
  return Math.ceil(durationSeconds) * 32;
}

/** Text transcripts students export from ClovaNote, phone voice memos, or subtitle files. */
export const TRANSCRIPT_FILE_EXTENSIONS = ["txt", "srt", "vtt"] as const;
/** A semester lecture transcript is far below this; larger text is almost surely not one. */
export const TRANSCRIPT_FILE_MAX_BYTES = 2 * 1024 * 1024;
/** Upper bound on transcript characters the server accepts (about 4 hours of speech). */
export const TRANSCRIPT_MAX_CHARS = 400_000;
/** Korean lecture speech averages about 6 characters per second (used only without timestamps). */
const SPOKEN_CHARS_PER_SECOND = 6;
export const SEGMENT_MAX_CHARS = 2000;
export const SEGMENT_MAX_COUNT = 5000;

export function isTranscriptFile(name: string, mime = ""): boolean {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if ((TRANSCRIPT_FILE_EXTENSIONS as readonly string[]).includes(ext)) return true;
  const base = mime.split(";")[0].trim().toLowerCase();
  return base === "text/plain" || base === "text/vtt" || base === "application/x-subrip";
}

/** UTF-8 first; Korean Windows exports (CP949/EUC-KR) fall back to euc-kr. */
export function decodeTranscriptBytes(bytes: ArrayBuffer): string {
  return decodeKoreanText(bytes, "euc-kr");
}

export interface ParsedTranscriptFile {
  segments: TranscriptSegmentT[];
  durationSeconds: number;
  /** false when the file had no timestamps and times were estimated from text length. */
  timed: boolean;
  /** true when the text did not fit in SEGMENT_MAX_COUNT segments or TRANSCRIPT_MAX_CHARS. */
  truncated: boolean;
}

// A clock needs two-digit minutes/seconds so ratios like "1:1" or "2:3" are never times.
const CLOCK = String.raw`\d{1,3}:\d{2}(?::\d{2})?`;
// "[00:12] 텍스트" or "00:12 텍스트" at the very start of a line.
const INLINE_TIME_RE = new RegExp(
  String.raw`^(?:\[(${CLOCK})(?:[.,]\d{1,3})?\]|(${CLOCK})(?=\s))\s?[-–:]?\s?(.*)$`,
  "u",
);
// ClovaNote style header: "참석자 1 00:12" or a short name, with the speech on the next lines.
const SPEAKER_TIME_RE = new RegExp(
  String.raw`^((?:참석자|화자|Speaker)\s?\d{1,3}|[가-힣A-Za-z][가-힣A-Za-z.]{0,11}(?: [가-힣A-Za-z.]{1,12})?)\s(${CLOCK})$`,
  "u",
);
// SRT/VTT cue timing: "00:00:01,000 --> 00:00:04,000"
const CUE_RE = new RegExp(String.raw`^(${CLOCK})(?:[.,]\d{1,3})?\s?-->\s?(${CLOCK})?`, "u");
const VTT_META_RE = /^(?:WEBVTT\b|Kind:|Language:|Region:|STYLE\b|NOTE\b)/u;
const CUE_TAG_RE = /<\/?(?:v|c|i|b|u|lang|ruby|rt)(?:[\s.][^>]*)?>|<\d{1,2}:\d{2}[^>]*>/giu;

function pushSegment(
  out: TranscriptSegmentT[],
  start: number,
  text: string,
  subtitles = false,
): boolean {
  // Cue tags exist only in subtitle files; plain lecture text may quote HTML on purpose.
  const clean = (subtitles ? text.replace(CUE_TAG_RE, "") : text).replace(/\s+/g, " ").trim();
  if (!clean) return true;
  const at = Math.min(Math.max(0, Math.floor(start)), LECTURE_MAX_SECONDS);
  for (let i = 0; i < clean.length; i += SEGMENT_MAX_CHARS) {
    if (out.length >= SEGMENT_MAX_COUNT) return false;
    out.push({ start: at, text: clean.slice(i, i + SEGMENT_MAX_CHARS) });
  }
  return true;
}

function clockStart(match: RegExpExecArray | null, ...groups: number[]): number | null {
  if (!match) return null;
  for (const g of groups) if (match[g]) return parseClock(match[g]);
  return null;
}

/**
 * "1:30 비율로" at the start of a line looks like a time. Bare clocks count only when nothing
 * clearer marks the times, many lines have one, and they move forward like a recording does.
 */
function bareClocksAreTimes(lines: string[]): boolean {
  const filled = lines.filter(Boolean);
  const bare: number[] = [];
  for (const line of filled) {
    if (CUE_RE.test(line) || SPEAKER_TIME_RE.test(line)) return false;
    const inline = INLINE_TIME_RE.exec(line);
    if (inline?.[1]) return false;
    const at = clockStart(inline, 2);
    if (at !== null) bare.push(at);
  }
  return (
    bare.length >= 2 &&
    bare.length / filled.length >= 0.25 &&
    bare.every((at, i) => i === 0 || at >= bare[i - 1]) &&
    bare[bare.length - 1] > bare[0]
  );
}

/**
 * Turns an exported transcript into segments. Timestamps are kept when present
 * (inline, speaker header, or subtitle cues); lines before the first timestamp are
 * treated as a title/date header and dropped. Plain text without times is split into
 * paragraphs and times are estimated from text length (the UI says so).
 */
export function parseTranscriptFile(raw: string): ParsedTranscriptFile {
  const lines = raw
    .replace(/^﻿/, "")
    .slice(0, TRANSCRIPT_MAX_CHARS * 2)
    .split(/\r?\n/)
    .map((l) => l.trim());
  const segments: TranscriptSegmentT[] = [];
  let pendingStart: number | null = null;
  let buffer: string[] = [];
  let timedCount = 0;
  let last = 0;
  let lastEnd = 0;
  let inNote = false;
  let fits = raw.length <= TRANSCRIPT_MAX_CHARS * 2;
  let subtitles = false;
  // Cue timings and speaker headers are strong signals; one is enough to trust the times.
  let strongTimes = false;
  const bareTimes = bareClocksAreTimes(lines);

  const flush = () => {
    if (pendingStart !== null && buffer.length && fits) {
      fits = pushSegment(segments, pendingStart, buffer.join(" "), subtitles);
    }
    buffer = [];
  };
  const startAt = (at: number) => {
    flush();
    timedCount += 1;
    // Times never go backwards; a jump back keeps the previous time instead of eating text.
    pendingStart = Math.max(at, last);
    last = pendingStart;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) {
      flush();
      inNote = false;
      continue;
    }
    // VTT header lines only before the first cue; later "Kind:" is speech.
    if (!subtitles && VTT_META_RE.test(line)) {
      flush();
      inNote = /^(?:NOTE|STYLE)\b/u.test(line);
      continue;
    }
    if (inNote) continue;
    const cue = CUE_RE.exec(line);
    if (cue) {
      const at = clockStart(cue, 1);
      if (at !== null) {
        subtitles = true;
        strongTimes = true;
        startAt(at);
        const end = clockStart(cue, 2);
        if (end !== null && end > lastEnd) lastEnd = end;
        continue;
      }
    }
    // An SRT cue number is a digit-only line directly above a cue timing line.
    if (/^\d+$/.test(line) && CUE_RE.test(lines[i + 1] ?? "")) continue;
    const speakerAt = clockStart(SPEAKER_TIME_RE.exec(line), 2);
    if (speakerAt !== null) {
      strongTimes = true;
      startAt(speakerAt);
      continue;
    }
    const inline = INLINE_TIME_RE.exec(line);
    const inlineAt = bareTimes ? clockStart(inline, 1, 2) : clockStart(inline, 1);
    if (inline && inlineAt !== null) {
      startAt(inlineAt);
      if (inline[3]?.trim()) buffer.push(inline[3].trim());
      continue;
    }
    // Before any timestamp the line is a header (title, date); keep it only for untimed text.
    if (pendingStart === null) continue;
    buffer.push(line);
  }
  flush();

  if ((timedCount >= 2 || (strongTimes && timedCount >= 1)) && segments.length) {
    const tail = segments.at(-1);
    const tailSeconds = tail ? Math.ceil(tail.text.length / SPOKEN_CHARS_PER_SECOND) : 0;
    const durationSeconds = Math.min(
      LECTURE_MAX_SECONDS,
      Math.max(1, lastEnd, (tail?.start ?? 0) + tailSeconds),
    );
    return { segments, durationSeconds, timed: true, truncated: !fits };
  }

  // No usable timestamps: paragraphs with estimated times.
  const text = raw.replace(/^﻿/, "");
  const paragraphs = text
    .slice(0, TRANSCRIPT_MAX_CHARS)
    .split(/\r?\n\s*\r?\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const estimated: TranscriptSegmentT[] = [];
  let clock = 0;
  let estimatedFits = text.length <= TRANSCRIPT_MAX_CHARS;
  for (const paragraph of paragraphs) {
    if (!pushSegment(estimated, clock, paragraph)) {
      estimatedFits = false;
      break;
    }
    clock += paragraph.length / SPOKEN_CHARS_PER_SECOND;
  }
  return {
    segments: estimated,
    durationSeconds: Math.min(LECTURE_MAX_SECONDS, Math.max(1, Math.ceil(clock))),
    timed: false,
    truncated: !estimatedFits,
  };
}

/** A whole phone number at the start of a text. */
const PHONE_AT_START = /^(?:010[-.\s]?\d{4}|01[16789][-.\s]?\d{3,4})[-.\s]?\d{4}(?!\d)/;
/** Digits that could begin a phone number and run to the end of a text. */
const PHONE_TAIL = /(?<![\w@.-])0[\d\s.-]{0,16}$/;

/**
 * A phone number read out with a pause lands in two or three segments ("010-1234", "-5678"),
 * and no piece looks like one on its own. Takes exactly the number out of those segments and
 * leaves every other digit where it was said.
 */
function maskSplitNumbers(groups: TranscriptSegmentT[], mask: (text: string) => string): void {
  for (let i = 0; i < groups.length - 1; i++) {
    const tail = PHONE_TAIL.exec(groups[i].text);
    if (!tail) continue;
    // [digits found, segments touched, letters taken from the last one]
    let best: [string, number, number] | null = null;
    let joins = [tail[0].trimEnd()];
    for (let next = i + 1; next < groups.length && next <= i + 2; next++) {
      const text = groups[next].text;
      const from = joins;
      // The pause may fall between two parts of the number or inside one.
      joins = from.flatMap((join) => [join + text.trimStart(), `${join} ${text.trimStart()}`]);
      // Binary said in groups ("010", "1011", "0101") is not a phone number.
      if (joins.some((join) => /^01[01] [01]{3,4} [01]{4}(?!\d)/.test(join))) break;
      for (const join of joins) {
        const found = PHONE_AT_START.exec(join)?.[0];
        const before = join.length - text.trimStart().length;
        if (!found || found.length <= before) continue;
        const digits = found.replace(/\D/g, "");
        if (!best || digits.length > best[0].length) {
          best = [digits, next, found.length - before + (text.length - text.trimStart().length)];
        }
      }
      if (!/^[\d\s.-]+$/.test(text)) break;
    }
    if (!best) continue;
    const [digits, last, taken] = best;
    const hidden = mask(digits);
    if (hidden === digits) continue;
    groups[i].text = groups[i].text.slice(0, tail.index) + hidden;
    for (let k = i + 1; k < last; k++) groups[k].text = "";
    groups[last].text = groups[last].text.slice(taken);
  }
}

/**
 * Server-side normalisation of a student transcript: masks personal info across
 * segment boundaries (same-start pieces are joined first), re-splits to the schema
 * limit and drops empty text. Returns null when the result breaks the limits.
 */
export function normalizeUploadedTranscript(
  segments: TranscriptSegmentT[],
  mask: (text: string) => string,
): TranscriptSegmentT[] | null {
  // Limits are checked before masking so a hostile payload cannot keep the regexes busy.
  if (segments.length > SEGMENT_MAX_COUNT) return null;
  let rawChars = 0;
  for (const seg of segments) rawChars += seg.text.length;
  if (rawChars > TRANSCRIPT_MAX_CHARS) return null;
  // Pieces of one utterance share a start; rejoin them (with a space, so words never fuse)
  // up to a bounded size so a number split across pieces is masked as a whole.
  const GROUP_MAX_CHARS = SEGMENT_MAX_CHARS * 4;
  const groups: TranscriptSegmentT[] = [];
  for (const seg of segments) {
    const prev = groups.at(-1);
    if (prev && prev.start === seg.start && prev.text.length + seg.text.length < GROUP_MAX_CHARS) {
      // A piece cut at exactly the segment limit is the same sentence; anything else is a
      // separate cue that happens to share the second.
      prev.text += prev.text.length % SEGMENT_MAX_CHARS === 0 ? seg.text : ` ${seg.text}`;
    } else groups.push({ ...seg });
  }
  // Whole numbers and addresses first, so that joining segments never cuts into one.
  for (const group of groups) group.text = mask(group.text);
  maskSplitNumbers(groups, mask);
  const out: TranscriptSegmentT[] = [];
  let chars = 0;
  for (const group of groups) {
    const text = mask(group.text).replace(/\s+/g, " ").trim();
    chars += text.length;
    for (let i = 0; i < text.length; ) {
      let end = Math.min(i + SEGMENT_MAX_CHARS, text.length);
      // Keep a "[masked-phone]" whole instead of cutting it in two.
      const mark = end < text.length && /\[[a-z-]{0,20}$/.exec(text.slice(i, end));
      if (mark && mark.index > 0) end = i + mark.index;
      // Nor an emoji, which is two characters long.
      if (end < text.length && end - i > 1 && /[\uD800-\uDBFF]/.test(text[end - 1])) end -= 1;
      out.push({ start: group.start, text: text.slice(i, end) });
      i = end;
    }
  }
  if (out.length > SEGMENT_MAX_COUNT || chars > TRANSCRIPT_MAX_CHARS) return null;
  const valid = TranscriptSegment.array().safeParse(out);
  return valid.success ? valid.data : null;
}

/** Saved on a finished recording when organizing the same transcript again can fill what is missing. */
export const NOTES_FAILED_MESSAGE =
  "자동 정리를 끝내지 못해 받아쓰기와 강조 표시만 보여 드려요. 다시 정리할 수 있어요.";
export const NOTES_PARTIAL_MESSAGE =
  "긴 강의라 일부 구간은 정리하지 못했어요. 다시 정리하면 채울 수 있어요.";

export function canReorganize(message: string | null): boolean {
  return message === NOTES_FAILED_MESSAGE || message === NOTES_PARTIAL_MESSAGE;
}

/**
 * Whether organizing an existing transcript counts as one organised transcript of the plan.
 * Finishing a paid transcription whose notes failed, in whole or in part, is free.
 */
export function usesTranscriptAllowance(opts: {
  live: boolean;
  reorganize: boolean;
  errorMessage: string | null;
}): boolean {
  return opts.live || (opts.reorganize && !canReorganize(opts.errorMessage));
}
