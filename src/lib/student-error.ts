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
 * Latin words a Korean message for students may contain: products, file types and units.
 * Any other word with a lowercase letter ("Invalid", "denied", "fetch") marks an English cause,
 * even a short one behind a Korean prefix. All-caps tokens (PDF, JWT) are left to RAW_MARKERS.
 */
const ALLOWED_WORDS = new Set([
  "ai",
  "api",
  "app",
  "apple",
  "arch",
  "campus",
  "android",
  "chatgpt",
  "chrome",
  "claude",
  "codex",
  "csv",
  "edge",
  "doc",
  "docx",
  "excel",
  "gemini",
  "google",
  "hwp",
  "hwpx",
  "ics",
  "ipad",
  "iphone",
  "kakao",
  "mac",
  "macos",
  "notion",
  "ocr",
  "office",
  "openai",
  "pc",
  "pdf",
  "plus",
  "ppt",
  "pptx",
  "pro",
  "safari",
  "txt",
  "url",
  "wav",
  "webm",
  "windows",
  "word",
  "xls",
  "xlsx",
  "zip",
  "mb",
  "gb",
  "kb",
  "jpg",
  "jpeg",
  "png",
  "heic",
  "m4a",
  "mp3",
  "mp4",
]);
/** File names are context, not causes: "lecture-notes.pdf: PDF를 합치지 못했어요." */
const FILE_EXT = "(?:pdf|docx?|pptx?|xlsx?|hwpx?|txt|csv|png|jpe?g|heic|m4a|mp3|mp4|wav|webm)";
/** A leading "<file name with spaces>.pdf: " as merge errors write it. */
const LEADING_FILE_NAME = new RegExp(`^[^:·—\\n]{1,80}\\.${FILE_EXT}\\s*(?::|·|—)\\s*`, "i");
const FILE_NAME = new RegExp(`[^\\s:·—]+\\.${FILE_EXT}\\b`, "gi");
/[^\s:·—]+\.(?:pdf|docx?|pptx?|xlsx?|hwpx?|txt|csv|png|jpe?g|heic|m4a|mp3|mp4|wav|webm)\b/gi;
const LATIN_WORD = /[A-Za-z]*[a-z][A-Za-z]*/g;
const RAW_MARKERS =
  /PGRST|ECONN|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|\bJWT\b|\bHTTP\b|\bSQL\b|\bNaN\b|\{"|"\s*:|https?:\/\//;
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
  const withoutFiles = text.replace(LEADING_FILE_NAME, "").replace(FILE_NAME, " ");
  if (RAW_MARKERS.test(withoutFiles)) return false;
  for (const [word] of withoutFiles.matchAll(LATIN_WORD)) {
    if (word.length > 1 && !ALLOWED_WORDS.has(word.toLowerCase())) return false;
  }
  return true;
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
