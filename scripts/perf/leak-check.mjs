// Memory-leak check for the /dev fixture pages (see docs/audit/2026-12-10-performance-review.md).
// Usage: node scripts/perf/leak-check.mjs <baseUrl> <scenario> <outDir> [cycles]
//   scenarios: calendar | palette | tools | study | idle
// Repeats a scenario, measures JS heap / DOM nodes / event listeners after a forced GC each cycle,
// and saves s1/s2/s3 heap snapshots that `memlab find-leaks` can read. Growing nodes or listeners
// per cycle means a leak; a small heap rise that levels off is browser JIT/font caches.
// Run it only against local fixture builds (fictional data), never a signed-in production tab.
// Set CHROMIUM_PATH to use a browser other than Playwright's own.

import { createWriteStream, mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const [base, name, out, cyclesArg] = process.argv.slice(2);
const cycles = Number(cyclesArg ?? 8);
// Heap snapshots can hold page data: keep them in a directory only this user can read.
// The output directory must not exist yet: it is created owner-only, and files inside are
// created exclusively ("wx"), so an existing file or symlink is never followed or overwritten.
mkdirSync(out, { mode: 0o700 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function click(page, label, role = "button") {
  const loc = page.getByRole(role, { name: label, exact: true }).first();
  await loc.click({ timeout: 8000 });
  await wait(300);
}
const scenarios = {
  calendar: {
    url: "/dev/campus-preview?view=calendar&scale=week&demo=1",
    action: async (p) => {
      for (let i = 0; i < 3; i++) await click(p, "다음 주");
      for (const s of ["월", "일", "년", "목록", "주"]) await click(p, s, "tab");
      await click(p, "일정 추가");
      await p.keyboard.press("Escape");
      await wait(300);
    },
    back: async (p) => click(p, "오늘"),
  },
  palette: {
    url: "/dev/campus-preview?view=today-filled",
    action: async (p) => {
      await p.keyboard.press("Control+k");
      await wait(300);
      await p.keyboard.type("자료", { delay: 30 });
      await wait(600);
      await p.keyboard.press("Escape");
      await wait(300);
      await click(p, "내 계정");
      await p.keyboard.press("Escape");
      await wait(300);
    },
    back: async () => {},
  },
  tools: {
    url: "/dev/campus-preview?view=tool-conversations",
    action: async (p) => {
      await click(p, "질문하기");
      await click(p, "새 채팅");
    },
    // Stay in the same document so anything the page retains across uses would show up.
    back: async (p) => {
      // Let the reset and its history refresh finish before sampling.
      await p.waitForLoadState("networkidle");
      await wait(300);
    },
  },
  study: {
    url: "/dev/study-preview",
    action: async (p) => {
      for (const s of ["요약 완료", "요약 전", "처리 중", "처리 실패"]) await click(p, s);
      await p.getByRole("button", { name: /^전체/ }).first().click();
      await click(p, "자료 메뉴");
      await p.keyboard.press("Escape");
      await wait(300);
    },
    back: async () => {},
  },
  idle: {
    // Home with live clock/tick timers left open: catches timers that accumulate state.
    url: "/dev/campus-preview?view=today-filled",
    action: async () => wait(15000),
    back: async () => {},
  },
};
const sc = scenarios[name];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const cdp = await page.context().newCDPSession(page);
await cdp.send("Performance.enable");
async function gc() {
  for (let i = 0; i < 3; i++) await cdp.send("HeapProfiler.collectGarbage");
  await wait(200);
}
async function metrics() {
  await gc();
  const m = Object.fromEntries(
    (await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]),
  );
  const d = await cdp.send("Memory.getDOMCounters");
  return {
    heapMB: +(m.JSHeapUsedSize / 1048576).toFixed(2),
    nodes: d.nodes,
    listeners: d.jsEventListeners,
    docs: d.documents,
  };
}
async function snapshot(file) {
  await gc();
  const ws = createWriteStream(file, { mode: 0o600, flags: "wx" });
  const onChunk = (e) => ws.write(e.chunk);
  cdp.on("HeapProfiler.addHeapSnapshotChunk", onChunk);
  await cdp.send("HeapProfiler.takeHeapSnapshot", { reportProgress: false });
  cdp.off("HeapProfiler.addHeapSnapshotChunk", onChunk);
  await new Promise((r) => ws.end(r));
}
await page.goto(base + sc.url, { waitUntil: "networkidle" });
await sc.action(page);
await sc.back(page); // warm-up
const series = [await metrics()];
await snapshot(`${out}/s1.heapsnapshot`);
await sc.action(page);
await snapshot(`${out}/s2.heapsnapshot`);
await sc.back(page);
for (let i = 0; i < cycles; i++) {
  await sc.action(page);
  await sc.back(page);
  series.push(await metrics());
}
await snapshot(`${out}/s3.heapsnapshot`);
await browser.close();
// The s2 step adds one more action/back between the first and last sample.
const measuredCycles = cycles + 1;
const first = series[0],
  last = series.at(-1);
const summary = {
  scenario: name,
  cycles,
  first,
  last,
  growthPerCycle: {
    heapKB: +(((last.heapMB - first.heapMB) * 1024) / measuredCycles).toFixed(1),
    nodes: +((last.nodes - first.nodes) / measuredCycles).toFixed(1),
    listeners: +((last.listeners - first.listeners) / measuredCycles).toFixed(1),
  },
  series,
};
writeFileSync(`${out}/metrics.json`, JSON.stringify(summary, null, 1), {
  mode: 0o600,
  flag: "wx",
});
// biome-ignore lint/suspicious/noConsole: CLI output
console.log(
  JSON.stringify({ scenario: name, first, last, growthPerCycle: summary.growthPerCycle }),
);
