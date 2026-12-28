import { desktopProviders, getDesktopBridge, savedProvider } from "./desktop-bridge";
import type { PdfPageRenderer } from "./desktop-pdf-render";
import { runInTurn } from "./own-ai/tasks";

/** Same page batch the desktop app accepts in one Claude Code run. */
const PAGES_PER_RUN = 10;
/** Longer PDFs take too long on a student's plan; the server reads those. */
export const MAX_LOCAL_READ_PAGES = 60;
/** Mirrors MAX_LOCAL_TRANSCRIPT_CHARS in /api/materials/finalize. */
const MAX_TRANSCRIPT_CHARS = 600_000;
/** After this the student has waited long enough; the server reads the PDF instead. */
const OVERALL_DEADLINE_MS = 6 * 60_000;
/**
 * Measured 2026-12-11 on Discrete Math PDFs (slides, a scanned textbook, answer
 * sheets): Haiku reading 768px page images matched Sonnet's text (0.96-0.98
 * similarity, same math and answers) at about 0.4-1원 per page, 15-20 times cheaper
 * than Sonnet. So Haiku reads every page and Sonnet re-reads only weak pages.
 */
const PAGE_LONG_SIDE = 768;
const FIRST_MODEL = "haiku";
const RETRY_MODEL = "sonnet";
/**
 * A page whose free text layer holds at least this many distinct Hangul syllables
 * must have this share of them in Haiku's text, or Sonnet reads it again. Distinct
 * syllables, so faux-bold text drawn twice or a repeated footer does not skew it.
 */
const MIN_HANGUL_TO_CHECK = 20;
const MIN_HANGUL_COVERAGE = 0.9;
/**
 * When more than this share of pages miss their text layer, the layer itself is
 * likely odd (hidden OCR text, decorative fonts): keep Haiku's text instead of
 * paying Sonnet for every page. The server still appends missing native text.
 */
const MAX_WEAK_SHARE = 0.5;
/** Below this many pages the "layer is odd" guess is unreliable and Sonnet is cheap. */
const MIN_PAGES_FOR_WEAK_SKIP = 4;
/**
 * Share of the text layer's Korean words (2+ characters) Haiku's text must hold, so a
 * dropped paragraph is caught even when its syllables appear elsewhere on the page.
 */
const MIN_KOREAN_WORD_COVERAGE = 0.85;
const UNREADABLE = "[unreadable]";

export function isPdfFile(file: Pick<File, "name" | "type">): boolean {
  return file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
}

/**
 * True when this page runs inside the desktop app build that can read PDFs, the AI
 * the student chose is Claude, and their Claude Code is signed in.
 */
export async function canReadPdfWithDesktopAi(): Promise<boolean> {
  const bridge = getDesktopBridge();
  if (!bridge?.capabilities?.includes("read-pdf") || !bridge.ai.readPdf) return false;
  if (savedProvider(desktopProviders(bridge)) !== "claude") return false;
  const status = await bridge.ai.status("claude").catch(() => null);
  return Boolean(status?.ok && status.data.installed && status.data.loggedIn);
}

export type DesktopPdfReadResult =
  | { ok: true; transcript: string; pageCount: number }
  | { ok: false; reason: string };

type ReadPdf = NonNullable<NonNullable<ReturnType<typeof getDesktopBridge>>["ai"]["readPdf"]>;
type OpenRenderer = (bytes: Uint8Array) => Promise<PdfPageRenderer>;

const defaultOpenRenderer: OpenRenderer = async (bytes) =>
  (await import("./desktop-pdf-render")).openPdfRenderer(bytes);

/**
 * Splits a run's answer into pages by `=== Page N ===`. A wanted page is kept only
 * when its header appears exactly once and it has text and no unreadable marker;
 * other wanted pages are left out so the caller reads them again. A header for a
 * page the run was not given is ignored, and the page before it is left out too.
 */
export function splitTranscriptPages(raw: string, pages: number[]): Map<number, string> {
  const text = raw.replace(/\r\n?/g, "\n");
  const wanted = new Set(pages);
  const found = new Map<number, string>();
  const seen = new Set<number>();
  const headers = [...text.matchAll(/^=== Page (\d+) ===[ \t]*$/gm)];
  let previous: number | null = null;
  headers.forEach((match, i) => {
    const page = Number(match[1]);
    if (!wanted.has(page)) {
      // Likely header-like text inside a page: the page before it may be cut short.
      if (previous !== null) found.delete(previous);
      return;
    }
    previous = page;
    const end = i + 1 < headers.length ? headers[i + 1].index : text.length;
    const body = text.slice(match.index, end).trim();
    const hasText = body.slice(match[0].length).trim().length > 0;
    if (seen.has(page)) found.delete(page);
    else if (hasText && !body.includes(UNREADABLE)) found.set(page, body);
    seen.add(page);
  });
  return found;
}

function hangulSyllables(text: string): Set<string> {
  return new Set(text.match(/[가-힣]/g) ?? []);
}

/**
 * Share of the text layer's Korean words (with 2+ Hangul syllables) found in the
 * transcript with spacing removed, or null when the layer has too few to judge.
 */
export function koreanWordCoverage(textLayer: string, transcript: string): number | null {
  const words = (textLayer.normalize("NFC").match(/[가-힣]{2,}/g) ?? []).filter(Boolean);
  if (words.length < MIN_HANGUL_TO_CHECK / 2) return null;
  const compact = transcript.normalize("NFC").replace(/\s+/g, "");
  const found = words.filter((word) => compact.includes(word)).length;
  return found / words.length;
}

/**
 * Share of the text layer's distinct Hangul syllables found in the transcript, or
 * null when the layer has too little Hangul to judge (scans, English, Hanja).
 */
export function hangulCoverage(textLayer: string, transcript: string): number | null {
  const expected = hangulSyllables(textLayer);
  if (expected.size < MIN_HANGUL_TO_CHECK) return null;
  const actual = hangulSyllables(transcript);
  let found = 0;
  for (const char of expected) if (actual.has(char)) found += 1;
  return found / expected.size;
}

/** Whole numbers of 3+ digits, written without thousands separators. */
function longNumbers(text: string): Set<string> {
  return new Set(text.replace(/(?<=\d),(?=\d{3}(?!\d))/g, "").match(/\d{3,}/g) ?? []);
}

/**
 * True when a number of the text layer is gone and the transcript has one the layer does
 * not know (925 read as 9250). One alone is normal: a page header left out, or a number
 * inside a figure.
 */
export function hasMisreadNumber(textLayer: string, transcript: string): boolean {
  const expected = longNumbers(textLayer);
  const actual = longNumbers(transcript);
  return (
    [...expected].some((number) => !actual.has(number)) &&
    [...actual].some((number) => !expected.has(number))
  );
}

function chunk(pages: number[]): number[][] {
  const runs: number[][] = [];
  for (let i = 0; i < pages.length; i += PAGES_PER_RUN)
    runs.push(pages.slice(i, i + PAGES_PER_RUN));
  return runs;
}

/**
 * Reads a PDF with the student's own Claude in the desktop app: each page is
 * rendered to a small JPEG and Haiku reads 10 pages per run. Pages it left out go
 * to Haiku once more; pages still missing, unreadable or unlike their own text layer
 * are read once more by Sonnet. Never throws: any failure returns ok:false and the caller lets the
 * server read the PDF as before. The server
 * re-checks every page before trusting the result.
 */
export async function readPdfWithDesktopAi(
  file: File,
  onProgress: (done: number, total: number) => void,
  options: { openRenderer?: OpenRenderer; cancelled?: () => boolean } = {},
): Promise<DesktopPdfReadResult> {
  const openRenderer = options.openRenderer ?? defaultOpenRenderer;
  const cancelled = options.cancelled ?? (() => false);
  const bridge = getDesktopBridge();
  const readPdf = bridge?.ai.readPdf;
  if (!readPdf) return { ok: false, reason: "unsupported" };
  let renderer: PdfPageRenderer | null = null;
  let timedOut = false;
  let stopWaiting = () => {};
  const stopped = new Promise<null>((resolve) => {
    stopWaiting = () => resolve(null);
  });
  const deadline = setTimeout(() => {
    timedOut = true;
    stopWaiting();
    void bridge?.ai.cancel({ kind: "read-pdf" });
  }, OVERALL_DEADLINE_MS);
  try {
    renderer = await openRenderer(new Uint8Array(await file.arrayBuffer()));
    const pageCount = renderer.pageCount;
    if (pageCount < 1) return { ok: false, reason: "no-pages" };
    if (pageCount > MAX_LOCAL_READ_PAGES) return { ok: false, reason: "too-many-pages" };
    const stop = (): string | null => (cancelled() ? "cancelled" : timedOut ? "deadline" : null);
    return await readAll(readPdf, renderer, onProgress, stop, stopped);
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.name : "error" };
  } finally {
    clearTimeout(deadline);
    await renderer?.destroy().catch(() => {});
  }
}

async function readAll(
  readPdf: ReadPdf,
  renderer: PdfPageRenderer,
  onProgress: (done: number, total: number) => void,
  stop: () => string | null,
  stopped: Promise<null>,
): Promise<DesktopPdfReadResult> {
  const pageCount = renderer.pageCount;
  const all = Array.from({ length: pageCount }, (_, i) => i + 1);
  const done = new Map<number, string>();
  // Haiku text of pages that missed their text layer: used when the Sonnet run answers
  // but leaves that page out. A failed Sonnet run sends the whole PDF to the server.
  const weak = new Map<number, string>();
  // Pages Haiku left out of its answer: asking it again is far cheaper than Sonnet.
  const skipped: number[] = [];
  const firstRuns = chunk(all);
  let total = firstRuns.length;
  let finished = 0;

  const readRun = async (
    pages: number[],
    model: typeof FIRST_MODEL | typeof RETRY_MODEL,
  ): Promise<string | null> => {
    onProgress(finished, total);
    const images: { page: number; image: Uint8Array }[] = [];
    for (const page of pages) {
      const reason = stop();
      if (reason) return reason;
      images.push({ page, image: await renderer.render(page, PAGE_LONG_SIDE) });
    }
    // The app runs one job at a time, so take turns with summaries already being made.
    // Waiting for that turn ends at the deadline too; a late turn then does nothing.
    const result = await Promise.race([
      runInTurn(async () => (stop() ? null : readPdf({ pages: images, model }))),
      stopped,
    ]);
    const after = stop();
    if (after) return after;
    if (!result) return "cancelled";
    if (!result.ok) return result.code;
    const headers = new Set(
      [...result.data.text.matchAll(/^=== Page (\d+) ===/gm)].map((match) => Number(match[1])),
    );
    skipped.push(...pages.filter((page) => !headers.has(page)));
    for (const [page, body] of splitTranscriptPages(result.data.text, pages)) {
      if (model === FIRST_MODEL && !(await keepsTextLayer(renderer, page, body))) {
        weak.set(page, body);
        continue;
      }
      done.set(page, body);
    }
    finished += 1;
    return null;
  };

  for (const pages of firstRuns) {
    const failure = await readRun(pages, FIRST_MODEL);
    if (failure) return { ok: false, reason: failure };
  }
  const secondRuns = chunk([...skipped]);
  total += secondRuns.length;
  for (const pages of secondRuns) {
    const failure = await readRun(pages, FIRST_MODEL);
    if (failure) return { ok: false, reason: failure };
  }
  if (pageCount >= MIN_PAGES_FOR_WEAK_SKIP && weak.size > pageCount * MAX_WEAK_SHARE) {
    for (const [page, body] of weak) done.set(page, body);
  }
  const retryRuns = chunk(all.filter((page) => !done.has(page)));
  total += retryRuns.length;
  for (const pages of retryRuns) {
    const failure = await readRun(pages, RETRY_MODEL);
    if (failure) return { ok: false, reason: failure };
  }
  for (const [page, body] of weak) if (!done.has(page)) done.set(page, body);
  if (done.size !== pageCount) return { ok: false, reason: "missing-pages" };

  onProgress(total, total);
  const transcript = all.map((page) => done.get(page)).join("\n\n");
  if (transcript.length > MAX_TRANSCRIPT_CHARS) return { ok: false, reason: "too-long" };
  return { ok: true, transcript, pageCount };
}

/** False when the page's free text layer shows Haiku dropped Korean text or misread a number. */
async function keepsTextLayer(
  renderer: PdfPageRenderer,
  page: number,
  body: string,
): Promise<boolean> {
  const layer = await renderer.text(page).catch(() => "");
  if (layer.trim() && hasMisreadNumber(layer, body)) return false;
  const syllables = hangulCoverage(layer, body);
  if (syllables !== null && syllables < MIN_HANGUL_COVERAGE) return false;
  const words = koreanWordCoverage(layer, body);
  return words === null || words >= MIN_KOREAN_WORD_COVERAGE;
}
