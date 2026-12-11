import { getDesktopBridge } from "./desktop-bridge";
import type { PdfPageRenderer } from "./desktop-pdf-render";

/** Same page batch the desktop app accepts in one Claude Code run. */
const PAGES_PER_RUN = 10;
/** Longer PDFs take too long on a student's plan; the server reads those. */
export const MAX_LOCAL_READ_PAGES = 60;
/** Mirrors MAX_LOCAL_TRANSCRIPT_CHARS in /api/materials/finalize. */
const MAX_TRANSCRIPT_CHARS = 600_000;
/** After this the student has waited long enough; the server reads the PDF instead. */
const OVERALL_DEADLINE_MS = 6 * 60_000;
/**
 * Page image sizes. Measured 2026-12-11 (Discrete Math PDFs, Sonnet): 768px read
 * 98.9% of the text at about half the cost of sending the PDF; pages that come back
 * incomplete are read once more at 1024px.
 */
const FIRST_LONG_SIDE = 768;
const RETRY_LONG_SIDE = 1024;
const UNREADABLE = "[unreadable]";

export function isPdfFile(file: Pick<File, "name" | "type">): boolean {
  return file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
}

/**
 * True when this page runs inside the desktop app build that can read PDFs and
 * the student's own Claude Code is signed in.
 */
export async function canReadPdfWithDesktopAi(): Promise<boolean> {
  const bridge = getDesktopBridge();
  if (!bridge?.capabilities?.includes("read-pdf") || !bridge.ai.readPdf) return false;
  const status = await bridge.ai.status().catch(() => null);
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

function chunk(pages: number[]): number[][] {
  const runs: number[][] = [];
  for (let i = 0; i < pages.length; i += PAGES_PER_RUN)
    runs.push(pages.slice(i, i + PAGES_PER_RUN));
  return runs;
}

/**
 * Reads a PDF with the student's own Claude in the desktop app: each page is
 * rendered to a small JPEG, 10 pages per run, and pages that come back missing or
 * unreadable are read once more at a larger size. Never throws: any failure returns
 * ok:false and the caller lets the server read the PDF as before. The server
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
  const deadline = setTimeout(() => {
    timedOut = true;
    void bridge?.ai.cancel({ kind: "read-pdf" });
  }, OVERALL_DEADLINE_MS);
  try {
    renderer = await openRenderer(new Uint8Array(await file.arrayBuffer()));
    const pageCount = renderer.pageCount;
    if (pageCount < 1) return { ok: false, reason: "no-pages" };
    if (pageCount > MAX_LOCAL_READ_PAGES) return { ok: false, reason: "too-many-pages" };
    const stop = (): string | null => (cancelled() ? "cancelled" : timedOut ? "deadline" : null);
    return await readAll(readPdf, renderer, onProgress, stop);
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
): Promise<DesktopPdfReadResult> {
  const pageCount = renderer.pageCount;
  const all = Array.from({ length: pageCount }, (_, i) => i + 1);
  const done = new Map<number, string>();
  const firstRuns = chunk(all);
  let total = firstRuns.length;
  let finished = 0;

  const readRun = async (pages: number[], longSide: number): Promise<string | null> => {
    onProgress(finished, total);
    const images: { page: number; image: Uint8Array }[] = [];
    for (const page of pages) {
      const stopped = stop();
      if (stopped) return stopped;
      images.push({ page, image: await renderer.render(page, longSide) });
    }
    const before = stop();
    if (before) return before;
    const result = await readPdf({ pages: images });
    const after = stop();
    if (after) return after;
    if (!result.ok) return result.code;
    for (const [page, body] of splitTranscriptPages(result.data.text, pages)) done.set(page, body);
    finished += 1;
    return null;
  };

  for (const pages of firstRuns) {
    const failure = await readRun(pages, FIRST_LONG_SIDE);
    if (failure) return { ok: false, reason: failure };
  }
  const retryRuns = chunk(all.filter((page) => !done.has(page)));
  total += retryRuns.length;
  for (const pages of retryRuns) {
    const failure = await readRun(pages, RETRY_LONG_SIDE);
    if (failure) return { ok: false, reason: failure };
  }
  if (done.size !== pageCount) return { ok: false, reason: "missing-pages" };

  onProgress(total, total);
  const transcript = all.map((page) => done.get(page)).join("\n\n");
  if (transcript.length > MAX_TRANSCRIPT_CHARS) return { ok: false, reason: "too-long" };
  return { ok: true, transcript, pageCount };
}
