import { afterEach, describe, expect, it, vi } from "vitest";

const { bridge } = vi.hoisted(() => ({
  bridge: { current: null as unknown, provider: "claude" },
}));
vi.mock("./desktop-bridge", () => ({
  getDesktopBridge: () => bridge.current,
  desktopProviders: () => ["claude", "codex"],
  savedProvider: () => bridge.provider,
}));

import {
  canReadPdfWithDesktopAi,
  hangulCoverage,
  hasMisreadNumber,
  koreanWordCoverage,
  readPdfWithDesktopAi,
  splitTranscriptPages,
} from "./desktop-pdf-read";
import type { PdfPageRenderer } from "./desktop-pdf-render";
import { runInTurn } from "./own-ai/tasks";

type ReadInput = { pages: { page: number; image: Uint8Array }[]; model?: string };

const file = { arrayBuffer: async () => new ArrayBuffer(8) } as unknown as File;

function fakeRenderer(pageCount: number, textLayer: (page: number) => string = () => "") {
  const renders: [number, number][] = [];
  const destroy = vi.fn(async () => {});
  const renderer: PdfPageRenderer = {
    pageCount,
    render: async (page, longSide) => {
      renders.push([page, longSide]);
      return new Uint8Array([0xff, 0xd8, 0xff, page]);
    },
    text: async (page) => textLayer(page),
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
  bridge.provider = "claude";
});

describe("canReadPdfWithDesktopAi", () => {
  const signedIn = { ok: true, data: { installed: true, loggedIn: true } };

  it("needs a new enough app, a signed-in Claude, and Claude as the chosen AI", async () => {
    expect(await canReadPdfWithDesktopAi()).toBe(false);
    const status = vi.fn(async () => signedIn);
    const ai = { readPdf: vi.fn(), status };
    bridge.current = { capabilities: ["generate"], ai };
    expect(await canReadPdfWithDesktopAi()).toBe(false);
    bridge.current = { capabilities: ["generate", "read-pdf"], ai };
    expect(await canReadPdfWithDesktopAi()).toBe(true);
    expect(status).toHaveBeenLastCalledWith("claude");
    // Someone who chose ChatGPT did not choose to send the file to Claude.
    bridge.provider = "codex";
    expect(await canReadPdfWithDesktopAi()).toBe(false);
  });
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

describe("hangulCoverage", () => {
  const layer = "이산수학 점화식 일반항 특성방정식 선형결합 귀납법 증명 초기값 동차 비동차";
  it("is null when the text layer has too little Korean to judge", () => {
    expect(hangulCoverage("Discrete math 1 2 3", "아무거나")).toBeNull();
    expect(hangulCoverage("", "본문")).toBeNull();
  });
  it("compares distinct syllables, so doubled faux-bold text does not count twice", () => {
    expect(hangulCoverage(`${layer} ${layer}`, `**${layer.replaceAll(" ", "")}** $a_n$`)).toBe(1);
    expect(hangulCoverage(layer, "이산수학 점화식")).toBeLessThan(0.5);
  });
});

describe("koreanWordCoverage", () => {
  it("catches a dropped paragraph whose syllables appear elsewhere on the page", () => {
    const kept = "점화식 일반항 특성방정식 선형결합 귀납법 증명 초기값 동차 비동차 해법";
    const dropped = "특성방정식의 근이 중근이면 일반항에 n을 곱한 항을 더한다 이것이 동차 해법이다";
    const layer = `${kept} ${dropped}`;
    expect(hangulCoverage(layer, kept)).toBeGreaterThan(0.6);
    expect(koreanWordCoverage(layer, kept)).toBeLessThan(0.85);
    expect(koreanWordCoverage(layer, layer.replaceAll(" ", "\n"))).toBe(1);
  });
  it("is null when there are too few Korean words", () => {
    expect(koreanWordCoverage("Discrete math 점화식", "x")).toBeNull();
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
    expect(new Set(readPdf.mock.calls.map(([input]) => input.model))).toEqual(new Set(["haiku"]));
    expect(result).toMatchObject({ ok: true, pageCount: 23 });
    if (result.ok) {
      expect(result.transcript.startsWith("=== Page 1 ===\n본문 1")).toBe(true);
      expect(result.transcript.endsWith("=== Page 23 ===\n본문 23")).toBe(true);
    }
    expect(progress).toHaveBeenLastCalledWith(3, 3);
    expect(renderer.destroy).toHaveBeenCalled();
  });

  it("asks Haiku again for left-out pages and Sonnet for unreadable ones", async () => {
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
    expect(readPdf.mock.calls.map(([input]) => [input.model, numbers(input)])).toEqual([
      ["haiku", [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]],
      ["haiku", [11, 12]],
      ["haiku", [4]],
      ["sonnet", [5]],
    ]);
    expect(result).toMatchObject({ ok: true, pageCount: 12 });
  });

  it("re-reads with Sonnet a page whose Haiku text misses the page's own Korean text", async () => {
    const layer =
      "점화식의 일반항을 구하는 방법은 특성방정식을 세우고 근을 찾아 선형결합으로 나타내는 것이다";
    const renderer = fakeRenderer(2, (page) => (page === 2 ? layer : ""));
    const readPdf = withReader(async (input: ReadInput) => {
      const pages = numbers(input);
      const text = pages
        .map((page) =>
          input.model === "sonnet" || page === 1
            ? `=== Page ${page} ===\n${layer}`
            : `=== Page ${page} ===\n점화식의 일반항`,
        )
        .join("\n");
      return { ok: true, data: { text, durationMs: 1 } };
    });
    const result = await readPdfWithDesktopAi(file, () => {}, { openRenderer: renderer.open });
    expect(readPdf.mock.calls.map(([input]) => [input.model, numbers(input)])).toEqual([
      ["haiku", [1, 2]],
      ["sonnet", [2]],
    ]);
    expect(result).toMatchObject({ ok: true, pageCount: 2 });
  });

  it("re-reads with Sonnet a page where Haiku changed a number", async () => {
    const renderer = fakeRenderer(2, (page) => (page === 2 ? "부품 번호 K25-925, 1,200개" : ""));
    const readPdf = withReader(async (input: ReadInput) => ({
      ok: true,
      data: {
        text: numbers(input)
          .map((page) => {
            const part = input.model === "sonnet" ? "K25-925" : "K25-9250";
            return `=== Page ${page} ===\n부품 번호 ${part}, 1200개`;
          })
          .join("\n"),
        durationMs: 1,
      },
    }));
    const result = await readPdfWithDesktopAi(file, () => {}, { openRenderer: renderer.open });
    expect(readPdf.mock.calls.map(([input]) => [input.model, numbers(input)])).toEqual([
      ["haiku", [1, 2]],
      ["sonnet", [2]],
    ]);
    if (result.ok) expect(result.transcript.endsWith("K25-925, 1200개")).toBe(true);
  });

  it("accepts a left-out page header or a number inside a figure", () => {
    expect(hasMisreadNumber("2026 운영체제 3강 4096바이트", "4096바이트")).toBe(false);
    expect(hasMisreadNumber("4,096바이트", "4096바이트 [그림: 512에서 시작]")).toBe(false);
  });

  it("keeps Haiku's text when most pages miss an odd text layer", async () => {
    const layer = "가나다라마바사아자차카타파하거너더러머버서어저처커터퍼허";
    const renderer = fakeRenderer(4, () => layer);
    const readPdf = withReader(async (input: ReadInput) => ({
      ok: true,
      data: { text: pagesText(numbers(input), "다른 글"), durationMs: 1 },
    }));
    const result = await readPdfWithDesktopAi(file, () => {}, { openRenderer: renderer.open });
    expect(readPdf.mock.calls.map(([input]) => input.model)).toEqual(["haiku"]);
    expect(result).toMatchObject({ ok: true, pageCount: 4 });
  });

  it("falls back to Haiku's text for a weak page Sonnet could not read", async () => {
    const layer = "가나다라마바사아자차카타파하거너더러머버서어저처커터퍼허";
    const renderer = fakeRenderer(3, (page) => (page === 3 ? layer : ""));
    const readPdf = withReader(async (input: ReadInput) =>
      input.model === "sonnet"
        ? { ok: true, data: { text: "=== Page 3 ===\n[unreadable]", durationMs: 1 } }
        : { ok: true, data: { text: pagesText(numbers(input)), durationMs: 1 } },
    );
    const result = await readPdfWithDesktopAi(file, () => {}, { openRenderer: renderer.open });
    expect(readPdf.mock.calls.map(([input]) => input.model)).toEqual(["haiku", "sonnet"]);
    expect(result).toMatchObject({ ok: true, pageCount: 3 });
    if (result.ok) expect(result.transcript.endsWith("=== Page 3 ===\n본문 3")).toBe(true);
  });

  it("still asks Sonnet for a weak page in a short PDF", async () => {
    const layer = "가나다라마바사아자차카타파하거너더러머버서어저처커터퍼허";
    const renderer = fakeRenderer(1, () => layer);
    const readPdf = withReader(async (input: ReadInput) => ({
      ok: true,
      data: {
        text: pagesText(numbers(input), input.model === "sonnet" ? layer : "다른 글"),
        durationMs: 1,
      },
    }));
    const result = await readPdfWithDesktopAi(file, () => {}, { openRenderer: renderer.open });
    expect(readPdf.mock.calls.map(([input]) => input.model)).toEqual(["haiku", "sonnet"]);
    expect(result).toMatchObject({ ok: true, pageCount: 1 });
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

  it("waits for a running own-AI task instead of colliding with it", async () => {
    const readPdf = withReader(async (input) => ({
      ok: true,
      data: { text: pagesText(numbers(input)), durationMs: 1 },
    }));
    let finish = () => {};
    const other = runInTurn(() => new Promise<void>((resolve) => (finish = resolve)));
    const read = readPdfWithDesktopAi(file, () => {}, { openRenderer: fakeRenderer(2).open });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(readPdf).not.toHaveBeenCalled();
    finish();
    await other;
    expect((await read).ok).toBe(true);
    expect(readPdf).toHaveBeenCalledTimes(1);
  });

  it("stops waiting for its turn at the deadline", async () => {
    vi.useFakeTimers();
    let finish = () => {};
    const other = runInTurn(() => new Promise<void>((resolve) => (finish = resolve)));
    try {
      const readPdf = withReader(async () => ({ ok: true, data: { text: "", durationMs: 1 } }));
      const read = readPdfWithDesktopAi(file, () => {}, { openRenderer: fakeRenderer(2).open });
      await vi.advanceTimersByTimeAsync(6 * 60_000);
      expect(await read).toEqual({ ok: false, reason: "deadline" });
      finish();
      await other;
      expect(readPdf).not.toHaveBeenCalled();
    } finally {
      finish();
      vi.useRealTimers();
    }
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
