// Re-captures the landing page's "실제 화면" images from the dev-only preview
// routes, which render the real components with example data (no login, no
// user data). Run against `next dev` started with the e2e Supabase stub:
//   node scripts/run-e2e-supabase-stub.mjs &
//   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54329 npx next dev --port 3010 &
//   node scripts/capture-landing.mjs [baseUrl]
// Set PLAYWRIGHT_CHROMIUM=/path/to/chromium if the bundled browser is missing.
import { chromium } from "playwright";

const base = process.argv[2] ?? "http://localhost:3010";
const out = new URL("../public/landing/", import.meta.url);

const COURSES = [
  { courseId: "c-ds", courseName: "자료구조", courseColor: "#7aa6d6" },
  { courseId: "c-algo", courseName: "알고리즘 기초", courseColor: "#8aa6c1" },
  { courseId: "c-ixd", courseName: "인터랙션 디자인", courseColor: "#c7b28e" },
  { courseId: "c-psy", courseName: "인지심리학", courseColor: "#9b8fe8" },
];

/** A believable month: weekly classes plus a few deadlines, an exam and a school event. */
function monthEvents(fromIso, toIso) {
  const from = new Date(fromIso);
  const to = new Date(toIso);
  const events = [];
  const at = (day, hour, minute = 0) => {
    const date = new Date(day);
    date.setUTCHours(hour - 9, minute, 0, 0); // KST → UTC
    return date.toISOString();
  };
  const weekly = [
    { course: COURSES[0], weekday: 1, start: 9, end: 10.5 },
    { course: COURSES[0], weekday: 3, start: 9, end: 10.5 },
    { course: COURSES[1], weekday: 3, start: 13, end: 14.5 },
    { course: COURSES[2], weekday: 2, start: 10, end: 12 },
    { course: COURSES[2], weekday: 4, start: 10, end: 12 },
    { course: COURSES[3], weekday: 5, start: 15, end: 16.5 },
  ];
  let id = 0;
  for (let day = new Date(from); day < to; day.setUTCDate(day.getUTCDate() + 1)) {
    const kst = new Date(day.getTime() + 9 * 3600000);
    for (const slot of weekly) {
      if (kst.getUTCDay() !== slot.weekday) continue;
      const startMinutes = (slot.start % 1) * 60;
      const endMinutes = (slot.end % 1) * 60;
      events.push({
        ...slot.course,
        id: `class-${id++}`,
        kind: "class",
        title: `${slot.course.courseName} 수업`,
        color: null,
        startsAt: at(kst, Math.floor(slot.start), startMinutes),
        endsAt: at(kst, Math.floor(slot.end), endMinutes),
        allDay: false,
        confirmed: true,
      });
    }
  }
  const month = new Date(from.getTime() + 15 * 86400000);
  const dayOf = (n) => new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), n));
  const deadlines = [
    {
      course: COURSES[0],
      kind: "assignment",
      title: "자료구조 과제 3 · 해시 테이블",
      day: 9,
      hour: 23,
    },
    {
      course: COURSES[2],
      kind: "presentation",
      title: "인터랙션 디자인 중간 발표",
      day: 12,
      hour: 10,
    },
    { course: COURSES[1], kind: "exam", title: "알고리즘 기초 기말고사", day: 17, hour: 13 },
    { course: COURSES[3], kind: "assignment", title: "인지심리학 실험 보고서", day: 19, hour: 18 },
    { course: COURSES[0], kind: "exam", title: "자료구조 기말고사", day: 22, hour: 9 },
  ];
  for (const item of deadlines) {
    events.push({
      ...item.course,
      id: `deadline-${id++}`,
      kind: item.kind,
      title: item.title,
      color: null,
      startsAt: at(dayOf(item.day), item.hour),
      endsAt: null,
      allDay: false,
      confirmed: true,
    });
  }
  events.push({
    id: "academic-1",
    kind: "etc",
    title: "기말고사 기간",
    startsAt: at(dayOf(15), 0),
    endsAt: at(dayOf(26), 0),
    allDay: true,
    confirmed: true,
    academicSource: { school: "예시대학교", url: "https://example.ac.kr/calendar" },
  });
  return events;
}

const shots = [
  {
    file: "product-calendar.png",
    path: "/dev/campus-preview?view=calendar&chrome=1&scale=month",
    viewport: { width: 1440, height: 900 },
    type: "png",
    before: async (page) => {
      await page.route(/\/api\/events\?/, (route) => {
        const query = new URL(route.request().url()).searchParams;
        route.fulfill({
          json: { ok: true, events: monthEvents(query.get("from"), query.get("to")) },
        });
      });
    },
    ready: async (page) => {
      await page.getByRole("tab", { name: "월", exact: true }).click();
      await page.locator('[title*="자료구조 기말고사"]').first().waitFor();
    },
  },
  {
    file: "product-tools.png",
    path: "/dashboard/tools",
    viewport: { width: 1440, height: 900 },
    type: "png",
  },
  {
    file: "product-material-split.jpg",
    path: "/dev/landing-material-preview",
    viewport: { width: 1270, height: 714 },
    type: "jpeg",
  },
  {
    file: "product-material-practice.jpg",
    path: "/dev/landing-material-preview?capture=practice",
    viewport: { width: 1270, height: 714 },
    type: "jpeg",
  },
  {
    file: "product-quiz.jpg",
    path: "/dev/landing-material-preview?capture=quiz",
    viewport: { width: 1270, height: 714 },
    type: "jpeg",
    // Frame the question card itself, just under a solid topbar.
    scrollTo: async (page) => {
      await page.addStyleTag({
        content: '[class*="topbar"]{background:#fbfbfa!important;backdrop-filter:none!important}',
      });
      // The page is too short to scroll the mode hint fully under the bar.
      await page.getByText("답을 확인할 때마다", { exact: false }).evaluate((el) => {
        el.style.visibility = "hidden";
      });
      const box = await page.getByText("점검 현황", { exact: true }).boundingBox();
      if (box) await page.evaluate((y) => window.scrollTo(0, y), Math.max(0, box.y - 92));
    },
  },
];

const browser = await chromium.launch(
  process.env.PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM } : {},
);
for (const shot of shots) {
  const context = await browser.newContext({
    viewport: shot.viewport,
    deviceScaleFactor: 2,
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    colorScheme: "light",
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  await shot.before?.(page);
  await page.goto(base + shot.path, { waitUntil: "networkidle" });
  await shot.ready?.(page);
  await page.evaluate(() => document.fonts.ready);
  // Hide the Next.js dev overlay badge from the capture.
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  // Some views focus their first control on mount, which scrolls the page.
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot.scrollTo?.(page);
  await page.waitForTimeout(400);
  await page.screenshot({
    path: new URL(shot.file, out).pathname,
    type: shot.type,
    ...(shot.type === "jpeg" ? { quality: 86 } : {}),
  });
  process.stdout.write(`captured ${shot.file}\n`);
  await context.close();
}
await browser.close();
