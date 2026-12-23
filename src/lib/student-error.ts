/**
 * Decides whether an error's text may be shown to a student.
 *
 * Our own errors carry Korean sentences written for students. Database, storage, AI provider,
 * runtime and validation errors carry English (or JSON) meant for us, sometimes behind a Korean
 * prefix ("삭제 실패: duplicate key value violates ..."). Those become the fallback.
 *
 * Pure and dependency-free so both API routes and client components can use it.
 */

const HANGUL = /[가-힣]/;
/**
 * Three English words in a row (each with a lowercase letter): a sentence of English, not
 * acronyms such as "PDF, DOCX, PPTX" inside Korean text.
 */
const WORD = "[A-Za-z]*[a-z][A-Za-z]*";
const ENGLISH_RUN = new RegExp(`(?:${WORD})(?:[\\s"'\`:,.()\\-_/]+(?:${WORD})){2,}`);
const RAW_MARKERS =
  /PGRST|ECONN|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|duplicate key|violates|constraint|relation "|syntax error|invalid input|Zod|TypeError|ReferenceError|undefined|NaN|\bnull\b|status code|stack|\{"|"\s*:|\bat [\w.<>]+ \(|https?:\/\//i;
const MAX_LENGTH = 300;
/** Separators our code puts between a Korean summary and a raw cause. */
const HEAD_SEPARATOR = /\s*(?::|·|—|\s-\s)\s*/;

function rawText(error: unknown): string {
  if (typeof error === "string") return error.trim();
  if (error instanceof Error) return error.message.trim();
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    return typeof message === "string" ? message.trim() : "";
  }
  return "";
}

/** True when the text reads as a Korean sentence for a student, with no raw cause inside. */
export function isStudentFacing(text: string): boolean {
  if (!text || text.length > MAX_LENGTH) return false;
  if (!HANGUL.test(text)) return false;
  return !ENGLISH_RUN.test(text) && !RAW_MARKERS.test(text);
}

/** Known raw causes worth a specific hint instead of the generic fallback. */
function knownCause(text: string): string | null {
  if (/\b413\b|too large|payload too large|entity too large/i.test(text)) {
    return "파일이 너무 커서 처리하지 못했어요. 더 작은 파일로 다시 올려 주세요.";
  }
  if (/\b429\b|rate.?limit|too many requests/i.test(text)) {
    return "요청이 잠깐 몰렸어요. 1분 뒤에 다시 시도해 주세요.";
  }
  if (/abort|timed? ?out|timeout/i.test(text)) {
    return "처리 시간이 너무 오래 걸렸어요. 다시 시도해 주세요.";
  }
  if (
    /failed to fetch|fetch failed|network ?error|load failed|ECONN|ENOTFOUND|EAI_AGAIN/i.test(text)
  ) {
    return "연결이 잠깐 끊겼어요. 다시 시도해 주세요.";
  }
  return null;
}

/**
 * The text a student should see for `error`.
 *
 * - A Korean message with no raw cause passes through.
 * - "<Korean sentence>: <raw cause>" keeps only the Korean sentence when it ends like one
 *   ("…못했어요"), so a specific message is not lost to the generic fallback.
 * - Timeouts, oversized files, rate limits and dropped connections get a specific hint, unless
 *   `hints` is false (the caller's fallback already fits the screen).
 * - Anything else becomes `fallback`.
 */
export function studentMessage(
  error: unknown,
  fallback: string,
  options: { hints?: boolean } = {},
): string {
  const text = rawText(error);
  if (isStudentFacing(text)) return text;
  const head = text.split(HEAD_SEPARATOR)[0]?.trim() ?? "";
  if (head !== text && isStudentFacing(head) && /[요다][.!]?$/.test(head)) {
    return /[.!]$/.test(head) ? head : `${head}.`;
  }
  return (options.hints === false ? null : knownCause(text)) ?? fallback;
}
