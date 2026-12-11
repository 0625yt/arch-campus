import { getDesktopBridge } from "./desktop-bridge";

/** Same page batch the desktop app accepts in one Claude Code run. */
const PAGES_PER_RUN = 10;
/** Longer PDFs take too long on a student's plan; the server reads those. */
export const MAX_LOCAL_READ_PAGES = 60;
/** Mirrors MAX_LOCAL_TRANSCRIPT_CHARS in /api/materials/finalize. */
const MAX_TRANSCRIPT_CHARS = 600_000;
/** After this the student has waited long enough; the server reads the PDF instead. */
const OVERALL_DEADLINE_MS = 6 * 60_000;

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

type PdfLib = typeof import("pdf-lib");
type LoadedPdf = Awaited<ReturnType<PdfLib["PDFDocument"]["load"]>>;

/**
 * Copies pages [fromPage, toPage] (1-based) into a new PDF. Claude Code then reads
 * the whole small file; asking it for a page range instead needs poppler's
 * pdftoppm, which most student PCs do not have (measured 2026-12-11 on a Mac).
 */
async function slicePages(
  lib: PdfLib,
  source: LoadedPdf,
  fromPage: number,
  toPage: number,
): Promise<Uint8Array> {
  const part = await lib.PDFDocument.create();
  const indices = Array.from({ length: toPage - fromPage + 1 }, (_, i) => fromPage - 1 + i);
  for (const page of await part.copyPages(source, indices)) part.addPage(page);
  return part.save();
}

/**
 * Quick check that every page of the run has its header, so a bad run fails fast.
 * The server's acceptLocalTranscript still checks order and duplicates strictly.
 */
function hasEveryPageHeader(text: string, fromPage: number, toPage: number): boolean {
  for (let page = fromPage; page <= toPage; page += 1) {
    if (!text.includes(`=== Page ${page} ===`)) return false;
  }
  return true;
}

export type DesktopPdfReadResult =
  | { ok: true; transcript: string; pageCount: number }
  | { ok: false; reason: string };

/**
 * Reads a PDF with the student's own Claude in the desktop app, 10 pages per run,
 * sending each run as its own small PDF.
 * Never throws: any failure returns ok:false and the caller lets the server read
 * the PDF as before. The server re-checks every page before trusting the result.
 */
export async function readPdfWithDesktopAi(
  file: File,
  onProgress: (done: number, total: number) => void,
): Promise<DesktopPdfReadResult> {
  const bridge = getDesktopBridge();
  const readPdf = bridge?.ai.readPdf;
  if (!readPdf) return { ok: false, reason: "unsupported" };
  try {
    const lib = await import("pdf-lib");
    const source = await lib.PDFDocument.load(new Uint8Array(await file.arrayBuffer()), {
      ignoreEncryption: true,
      updateMetadata: false,
    });
    // Slices of an encrypted PDF would carry undecodable streams; the server reads it.
    if (source.isEncrypted) return { ok: false, reason: "encrypted" };
    // copyPages follows link targets, so a slice would carry the pages its links
    // point at. Claude does not need links: drop them before any slicing.
    for (const page of source.getPages()) page.node.delete(lib.PDFName.of("Annots"));
    const pageCount = source.getPageCount();
    if (pageCount < 1) return { ok: false, reason: "no-pages" };
    if (pageCount > MAX_LOCAL_READ_PAGES) return { ok: false, reason: "too-many-pages" };

    const runs = Math.ceil(pageCount / PAGES_PER_RUN);
    let timedOut = false;
    const deadline = setTimeout(() => {
      timedOut = true;
      void bridge?.ai.cancel({ kind: "read-pdf" });
    }, OVERALL_DEADLINE_MS);
    try {
      return await readRuns(
        readPdf,
        (from, to) => slicePages(lib, source, from, to),
        pageCount,
        runs,
        onProgress,
        () => timedOut,
      );
    } finally {
      clearTimeout(deadline);
    }
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.name : "error" };
  }
}

async function readRuns(
  readPdf: NonNullable<NonNullable<ReturnType<typeof getDesktopBridge>>["ai"]["readPdf"]>,
  slice: (fromPage: number, toPage: number) => Promise<Uint8Array>,
  pageCount: number,
  runs: number,
  onProgress: (done: number, total: number) => void,
  timedOut: () => boolean,
): Promise<DesktopPdfReadResult> {
  const parts: string[] = [];
  let length = 0;
  for (let run = 0; run < runs; run += 1) {
    onProgress(run, runs);
    const fromPage = run * PAGES_PER_RUN + 1;
    const toPage = Math.min(pageCount, fromPage + PAGES_PER_RUN - 1);
    if (timedOut()) return { ok: false, reason: "deadline" };
    const pdf = await slice(fromPage, toPage);
    if (timedOut()) return { ok: false, reason: "deadline" };
    const result = await readPdf({ pdf, fromPage, toPage });
    if (timedOut()) return { ok: false, reason: "deadline" };
    if (!result.ok) return { ok: false, reason: result.code };
    // Claude Code can answer "could not read" without an error flag.
    if (!hasEveryPageHeader(result.data.text, fromPage, toPage)) {
      return { ok: false, reason: "missing-pages" };
    }
    length += result.data.text.length;
    if (length > MAX_TRANSCRIPT_CHARS) return { ok: false, reason: "too-long" };
    parts.push(result.data.text.trim());
  }
  onProgress(runs, runs);
  return { ok: true, transcript: parts.join("\n\n"), pageCount };
}
