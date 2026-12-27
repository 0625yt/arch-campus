// Re-captures the app pictures of the landing page (public/landing/<screen>-<phone|wide>-<theme>.webp).
// Home, study and tools come from the preview routes, which use example data and need no login:
//   npm run dev -- --port 3010
//   node scripts/capture-landing.mjs [baseUrl] [storageState.json]
// Calendar, review and summary read the database. They are only taken with a Playwright storage
// state of a LOCAL account that holds example data. Never point this at a real student's account.
import { chromium } from "playwright";
import sharp from "sharp"; // Comes with Next.js.

const base = process.argv[2] ?? "http://localhost:3010";
const storageState = process.argv[3];
const out = new URL("../public/landing/", import.meta.url);

/** The Wednesday that the landing page's own arch shows too (src/app/landing/hero-arch.tsx). */
const MORNING = "2026-10-14T08:20:00+09:00";
const home = `/dev/campus-preview?demo=week&at=${encodeURIComponent(MORNING)}`;
const summary = process.env.SUMMARY_PATH; // /dashboard/study/<course>/<material>

const shots = [
  { name: "home", path: home, clock: MORNING },
  // Cut above the entry bar, which floats over the next section.
  { name: "home", path: home, clock: MORNING, wide: true, height: 726 },
  { name: "study", path: "/dev/campus-preview?view=study" },
  { name: "tools", path: "/dev/campus-preview?view=tools" },
  ...(storageState
    ? [
        { name: "calendar", path: "/dashboard/calendar?scale=month" },
        { name: "review", path: "/dashboard/review" },
        ...(summary ? [{ name: "summary", path: summary }] : []),
      ]
    : []),
];

const browser = await chromium.launch(
  process.env.PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM } : {},
);
for (const theme of ["light", "dark"]) {
  for (const { name, path, clock, wide = false, height } of shots) {
    const context = await browser.newContext({
      viewport: wide ? { width: 1280, height: 800 } : { width: 390, height: 844 },
      isMobile: !wide,
      hasTouch: !wide,
      deviceScaleFactor: 2,
      locale: "ko-KR",
      timezoneId: "Asia/Seoul",
      colorScheme: theme,
      reducedMotion: "reduce",
      serviceWorkers: "block",
      storageState,
    });
    await context.addInitScript((value) => localStorage.setItem("arch-theme", value), theme);
    const page = await context.newPage();
    if (clock) await page.clock.setFixedTime(new Date(clock));
    await page.goto(base + path, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
    await page.waitForTimeout(1500);
    const png = await page.screenshot(
      height ? { clip: { x: 0, y: 0, width: 1280, height } } : undefined,
    );
    const file = `${name}-${wide ? "wide" : "phone"}-${theme}.webp`;
    await sharp(png).webp({ quality: 84 }).toFile(new URL(file, out).pathname);
    process.stdout.write(`captured ${file}\n`);
    await context.close();
  }
}
await browser.close();
