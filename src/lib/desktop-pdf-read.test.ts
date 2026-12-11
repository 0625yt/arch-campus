import { PDFDocument, PDFName, PDFPageLeaf } from "pdf-lib";
import { afterEach, describe, expect, it, vi } from "vitest";

const { bridge } = vi.hoisted(() => ({ bridge: { current: null as unknown } }));
vi.mock("./desktop-bridge", () => ({ getDesktopBridge: () => bridge.current }));

import { readPdfWithDesktopAi } from "./desktop-pdf-read";

type ReadInput = { pdf: Uint8Array; fromPage: number; toPage: number };

async function pdfFile(pages: number): Promise<File> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i += 1) doc.addPage([200 + i, 300]);
  const bytes = await doc.save();
  return { arrayBuffer: async () => bytes.slice().buffer } as unknown as File;
}

function headers(fromPage: number, toPage: number): string {
  const lines: string[] = [];
  for (let page = fromPage; page <= toPage; page += 1) lines.push(`=== Page ${page} ===\n본문`);
  return lines.join("\n");
}

function withReader(readPdf: (input: ReadInput) => unknown) {
  bridge.current = { version: 1, capabilities: ["read-pdf"], ai: { readPdf: vi.fn(readPdf) } };
  return (bridge.current as { ai: { readPdf: ReturnType<typeof vi.fn> } }).ai.readPdf;
}

afterEach(() => {
  bridge.current = null;
});

describe("readPdfWithDesktopAi", () => {
  it("sends each 10-page run as its own PDF holding exactly those pages", async () => {
    const widths: number[][] = [];
    const readPdf = withReader(async ({ pdf, fromPage, toPage }) => {
      const part = await PDFDocument.load(pdf);
      widths.push(part.getPages().map((page) => page.getWidth()));
      return { ok: true, data: { text: headers(fromPage, toPage), durationMs: 1 } };
    });
    const progress = vi.fn();
    const result = await readPdfWithDesktopAi(await pdfFile(23), progress);
    expect(readPdf.mock.calls.map(([input]) => [input.fromPage, input.toPage])).toEqual([
      [1, 10],
      [11, 20],
      [21, 23],
    ]);
    // Page i of the original is 200 + (i - 1) points wide.
    expect(widths).toEqual([
      Array.from({ length: 10 }, (_, i) => 200 + i),
      Array.from({ length: 10 }, (_, i) => 210 + i),
      [220, 221, 222],
    ]);
    expect(result).toMatchObject({ ok: true, pageCount: 23 });
    expect(progress).toHaveBeenLastCalledWith(3, 3);
  });

  it("fails when a run comes back without every page header", async () => {
    const readPdf = withReader(async () => ({
      ok: true,
      data: { text: "PDF를 읽지 못했어요.", durationMs: 1 },
    }));
    expect(await readPdfWithDesktopAi(await pdfFile(12), () => {})).toEqual({
      ok: false,
      reason: "missing-pages",
    });
    expect(readPdf).toHaveBeenCalledOnce();
  });

  it("fails when a later run is missing some page headers", async () => {
    const readPdf = withReader(async ({ fromPage, toPage }) => ({
      ok: true,
      data: { text: headers(fromPage, fromPage === 11 ? 15 : toPage), durationMs: 1 },
    }));
    expect(await readPdfWithDesktopAi(await pdfFile(20), () => {})).toEqual({
      ok: false,
      reason: "missing-pages",
    });
    expect(readPdf).toHaveBeenCalledTimes(2);
  });

  it("drops link annotations so a slice does not drag in other pages", async () => {
    const doc = await PDFDocument.create();
    for (let i = 0; i < 12; i += 1) doc.addPage([200, 300]);
    const first = doc.getPage(0);
    const link = doc.context.obj({
      Type: "Annot",
      Subtype: "Link",
      Rect: [0, 0, 10, 10],
      Dest: [doc.getPage(11).ref, "Fit"],
    });
    first.node.set(PDFName.of("Annots"), doc.context.obj([doc.context.register(link)]));
    const bytes = await doc.save();
    const file = { arrayBuffer: async () => bytes.slice().buffer } as unknown as File;
    const pageObjects: number[] = [];
    withReader(async ({ pdf, fromPage, toPage }) => {
      const part = await PDFDocument.load(pdf);
      // Only the run's own pages: the link target (page 12) must not ride along in run 1.
      pageObjects.push(
        part.context.enumerateIndirectObjects().filter(([, obj]) => obj instanceof PDFPageLeaf)
          .length,
      );
      return { ok: true, data: { text: headers(fromPage, toPage), durationMs: 1 } };
    });
    expect(await readPdfWithDesktopAi(file, () => {})).toMatchObject({ ok: true });
    expect(pageObjects).toEqual([10, 2]);
  });

  it("leaves long PDFs to the server without running Claude", async () => {
    const readPdf = withReader(async () => ({ ok: true, data: { text: "x", durationMs: 1 } }));
    expect(await readPdfWithDesktopAi(await pdfFile(61), () => {})).toEqual({
      ok: false,
      reason: "too-many-pages",
    });
    expect(readPdf).not.toHaveBeenCalled();
  });

  it("stops at the first failed run so the server reads the whole PDF", async () => {
    const readPdf = withReader(async () => ({ ok: false, code: "limit_reached", message: "" }));
    expect(await readPdfWithDesktopAi(await pdfFile(15), () => {})).toEqual({
      ok: false,
      reason: "limit_reached",
    });
    expect(readPdf).toHaveBeenCalledOnce();
  });

  it("reports unsupported outside the desktop app", async () => {
    expect(await readPdfWithDesktopAi(await pdfFile(1), () => {})).toEqual({
      ok: false,
      reason: "unsupported",
    });
  });
});
