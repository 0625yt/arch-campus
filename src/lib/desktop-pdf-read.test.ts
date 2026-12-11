import { afterEach, describe, expect, it, vi } from "vitest";

const { bridge, getPageCount } = vi.hoisted(() => ({
  bridge: { current: null as unknown },
  getPageCount: vi.fn(),
}));
vi.mock("./desktop-bridge", () => ({ getDesktopBridge: () => bridge.current }));
vi.mock("pdf-lib", () => ({
  PDFDocument: { load: async () => ({ getPageCount }) },
}));

import { readPdfWithDesktopAi } from "./desktop-pdf-read";

const file = { arrayBuffer: async () => new ArrayBuffer(8) } as unknown as File;

function withReader(readPdf: (input: { fromPage: number; toPage: number }) => unknown) {
  bridge.current = { version: 1, capabilities: ["read-pdf"], ai: { readPdf: vi.fn(readPdf) } };
  return (bridge.current as { ai: { readPdf: ReturnType<typeof vi.fn> } }).ai.readPdf;
}

afterEach(() => {
  bridge.current = null;
  getPageCount.mockReset();
});

describe("readPdfWithDesktopAi", () => {
  it("reads 10 pages per run and joins the pages in order", async () => {
    getPageCount.mockReturnValue(23);
    const readPdf = withReader(async ({ fromPage, toPage }) => ({
      ok: true,
      data: { text: `=== Page ${fromPage} ===\n…${toPage}`, durationMs: 1 },
    }));
    const progress = vi.fn();
    const result = await readPdfWithDesktopAi(file, progress);
    expect(readPdf.mock.calls.map(([input]) => [input.fromPage, input.toPage])).toEqual([
      [1, 10],
      [11, 20],
      [21, 23],
    ]);
    expect(result).toMatchObject({ ok: true, pageCount: 23 });
    expect(progress).toHaveBeenLastCalledWith(3, 3);
  });

  it("leaves long PDFs to the server without running Claude", async () => {
    getPageCount.mockReturnValue(61);
    const readPdf = withReader(async () => ({ ok: true, data: { text: "x", durationMs: 1 } }));
    expect(await readPdfWithDesktopAi(file, () => {})).toEqual({
      ok: false,
      reason: "too-many-pages",
    });
    expect(readPdf).not.toHaveBeenCalled();
  });

  it("stops at the first failed run so the server reads the whole PDF", async () => {
    getPageCount.mockReturnValue(15);
    const readPdf = withReader(async () => ({ ok: false, code: "limit_reached", message: "" }));
    expect(await readPdfWithDesktopAi(file, () => {})).toEqual({
      ok: false,
      reason: "limit_reached",
    });
    expect(readPdf).toHaveBeenCalledOnce();
  });

  it("reports unsupported outside the desktop app", async () => {
    expect(await readPdfWithDesktopAi(file, () => {})).toEqual({
      ok: false,
      reason: "unsupported",
    });
  });
});
