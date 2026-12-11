import { afterEach, describe, expect, it, vi } from "vitest";

const { bridge } = vi.hoisted(() => ({ bridge: { current: null as unknown } }));
vi.mock("./desktop-bridge", () => ({ getDesktopBridge: () => bridge.current }));

import { readPdfWithDesktopAi, splitTranscriptPages } from "./desktop-pdf-read";
import type { PdfPageRenderer } from "./desktop-pdf-render";

type ReadInput = { pages: { page: number; image: Uint8Array }[] };

const file = { arrayBuffer: async () => new ArrayBuffer(8) } as unknown as File;

function fakeRenderer(pageCount: number) {
  const renders: [number, number][] = [];
  const destroy = vi.fn(async () => {});
  const renderer: PdfPageRenderer = {
    pageCount,
    render: async (page, longSide) => {
      renders.push([page, longSide]);
      return new Uint8Array([0xff, 0xd8, 0xff, page]);
    },
    destroy,
  };
  return { open: async () => renderer, renders, destroy };
}

function pagesText(pages: number[], body = "본문"): string {
  return pages.map((page) => `=== Page ${page} ===\n${body} ${page}`).join("\n");
}

function withReader(readPdf: (input: ReadInput) => unknown) {
  bridge.current = {
    version: 1,
    capabilities: ["read-pdf"],
    ai: { readPdf: vi.fn(readPdf), cancel: vi.fn() },
  };
  return (bridge.current as { ai: { readPdf: ReturnType<typeof vi.fn> } }).ai.readPdf;
}

const numbers = (input: ReadInput) => input.pages.map((entry) => entry.page);

afterEach(() => {
  bridge.current = null;
});

describe("splitTranscriptPages", () => {
  it("keeps each wanted page once and drops unreadable or duplicated pages", () => {
    const text = [
      "작업을 시작해요",
      "=== Page 1 ===\n가",
      "=== Page 2 ===\n나 [unreadable]",
      "=== Page 3 ===\n다",
      "=== Page 3 ===\n다시",
      "=== Page 4 ===\n라",
    ].join("\n");
    const found = splitTranscriptPages(text, [1, 2, 3, 4]);
    expect([...found.keys()]).toEqual([1, 4]);
    expect(found.get(1)).toBe("=== Page 1 ===\n가");
  });

  it("drops the page before a header for a page the run was not given", () => {
    const found = splitTranscriptPages(pagesText([1, 9, 2]), [1, 2, 3]);
    expect([...found.keys()]).toEqual([2]);
  });

  it("reads Windows line endings and drops header-only pages", () => {
    const found = splitTranscriptPages("=== Page 1 ===\r\n가\r\n=== Page 2 ===\r\n", [1, 2]);
    expect([...found.keys()]).toEqual([1]);
    expect(found.get(1)).toBe("=== Page 1 ===\n가");
  });
});

describe("readPdfWithDesktopAi", () => {
  it("renders 768px page images, 10 per run, and joins the pages in order", async () => {
    const renderer = fakeRenderer(23);
    const readPdf = withReader(async (input: ReadInput) => ({
      ok: true,
      data: { text: pagesText(numbers(input)), durationMs: 1 },
    }));
    const progress = vi.fn();
    const result = await readPdfWithDesktopAi(file, progress, { openRenderer: renderer.open });
    expect(readPdf.mock.calls.map(([input]) => numbers(input))).toEqual([
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      [11, 12, 13, 14, 15, 16, 17, 18, 19, 20],
      [21, 22, 23],
    ]);
    expect(new Set(renderer.renders.map(([, side]) => side))).toEqual(new Set([768]));
    expect(result).toMatchObject({ ok: true, pageCount: 23 });
    if (result.ok) {
      expect(result.transcript.startsWith("=== Page 1 ===\n본문 1")).toBe(true);
      expect(result.transcript.endsWith("=== Page 23 ===\n본문 23")).toBe(true);
    }
    expect(progress).toHaveBeenLastCalledWith(3, 3);
    expect(renderer.destroy).toHaveBeenCalled();
  });

  it("reads missing or unreadable pages once more at 1024px", async () => {
    const renderer = fakeRenderer(12);
    const readPdf = withReader(async (input: ReadInput) => {
      const pages = numbers(input);
      if (pages[0] === 1) {
        // Page 4 is skipped and page 5 is unreadable on the first try.
        const text = pages
          .filter((page) => page !== 4)
          .map((page) => `=== Page ${page} ===\n${page === 5 ? "[unreadable]" : `본문 ${page}`}`)
          .join("\n");
        return { ok: true, data: { text, durationMs: 1 } };
      }
      return { ok: true, data: { text: pagesText(pages), durationMs: 1 } };
    });
    const result = await readPdfWithDesktopAi(file, () => {}, { openRenderer: renderer.open });
    expect(readPdf.mock.calls.map(([input]) => numbers(input))).toEqual([
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      [11, 12],
      [4, 5],
    ]);
    expect(renderer.renders.filter(([, side]) => side === 1024)).toEqual([
      [4, 1024],
      [5, 1024],
    ]);
    expect(result).toMatchObject({ ok: true, pageCount: 12 });
  });

  it("gives up when a page is still missing after the retry", async () => {
    const renderer = fakeRenderer(3);
    withReader(async (input: ReadInput) => ({
      ok: true,
      data: { text: pagesText(numbers(input).filter((page) => page !== 2)), durationMs: 1 },
    }));
    expect(await readPdfWithDesktopAi(file, () => {}, { openRenderer: renderer.open })).toEqual({
      ok: false,
      reason: "missing-pages",
    });
  });

  it("stops before the next run once the caller cancels", async () => {
    let cancel = false;
    const readPdf = withReader(async (input: ReadInput) => {
      cancel = true;
      return { ok: true, data: { text: pagesText(numbers(input)), durationMs: 1 } };
    });
    expect(
      await readPdfWithDesktopAi(file, () => {}, {
        openRenderer: fakeRenderer(25).open,
        cancelled: () => cancel,
      }),
    ).toEqual({ ok: false, reason: "cancelled" });
    expect(readPdf).toHaveBeenCalledOnce();
  });

  it("leaves long PDFs to the server without running Claude", async () => {
    const readPdf = withReader(async () => ({ ok: true, data: { text: "x", durationMs: 1 } }));
    expect(
      await readPdfWithDesktopAi(file, () => {}, { openRenderer: fakeRenderer(61).open }),
    ).toEqual({
      ok: false,
      reason: "too-many-pages",
    });
    expect(readPdf).not.toHaveBeenCalled();
  });

  it("stops at the first failed run so the server reads the whole PDF", async () => {
    const readPdf = withReader(async () => ({ ok: false, code: "limit_reached", message: "" }));
    expect(
      await readPdfWithDesktopAi(file, () => {}, { openRenderer: fakeRenderer(15).open }),
    ).toEqual({
      ok: false,
      reason: "limit_reached",
    });
    expect(readPdf).toHaveBeenCalledOnce();
  });

  it("returns ok:false when the PDF cannot be opened", async () => {
    withReader(async () => ({ ok: true, data: { text: "", durationMs: 1 } }));
    const open = async () => {
      throw Object.assign(new Error("password"), { name: "PasswordException" });
    };
    expect(await readPdfWithDesktopAi(file, () => {}, { openRenderer: open })).toEqual({
      ok: false,
      reason: "PasswordException",
    });
  });

  it("reports unsupported outside the desktop app", async () => {
    expect(
      await readPdfWithDesktopAi(file, () => {}, { openRenderer: fakeRenderer(1).open }),
    ).toEqual({
      ok: false,
      reason: "unsupported",
    });
  });
});
