import { expect, test } from "@playwright/test";
import type { EventView } from "../src/lib/data/events";
import { kstDateKey, kstDateKeyToIso } from "../src/lib/kst";

test.use({ serviceWorkers: "block" });

test("수업 시간에는 홈의 아치 아래에서 바로 녹음을 시작한다", async ({ page }) => {
  // Monday 09:30 KST: 자료구조 is in progress.
  const at = "2026-12-07T00:30:00Z";
  await page.clock.setFixedTime(new Date(at));
  await page.goto(`/dev/campus-preview?at=${at}`);
  const card = page.getByRole("region", { name: "이번 주 시간표" });
  const record = card.getByRole("link", { name: "녹음 올리기" });
  await expect(record).toBeVisible();
  await expect(record).toHaveAttribute("href", /\/dashboard\/study\/[^/]+\/lectures$/);
  expect((await record.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await expect(card.getByRole("link", { name: "과목 자료" })).toBeVisible();
});

test("수업이 아닐 때는 녹음 대신 과목 자료를 보여준다", async ({ page }) => {
  // Sunday: the next class is on Monday, and the arches show the coming week.
  const at = "2026-12-06T03:00:00Z";
  await page.clock.setFixedTime(new Date(at));
  await page.goto(`/dev/campus-preview?at=${at}`);
  const card = page.getByRole("region", { name: "이번 주 시간표" });
  await expect(card.getByText("내일은 9:00 자료구조부터 있어요")).toBeVisible();
  await card.getByRole("button", { name: "12월 7일 월요일", exact: true }).click();
  await expect(card.getByRole("link", { name: /과목 자료/ })).toBeVisible();
  await expect(card.getByRole("link", { name: "녹음 올리기" })).toHaveCount(0);
});

test("일정에서 수업을 누르면 이 수업 녹음으로 들어간다", async ({ page }) => {
  const today = kstDateKey(new Date());
  const fixtures = [
    {
      id: "class-slot",
      kind: "class",
      title: "운영체제",
      courseId: "course-os",
      courseName: "운영체제",
      startsAt: kstDateKeyToIso(today, "09:00"),
      endsAt: kstDateKeyToIso(today, "10:15"),
      allDay: false,
      confirmed: true,
    },
  ] as Partial<EventView>[];
  await page.route(/\/api\/events\?/, (route) =>
    route.fulfill({ json: { ok: true, events: fixtures } }),
  );
  await page.goto("/dev/campus-preview?view=calendar&scale=agenda");
  await page.getByRole("button", { name: /09:00 운영체제/ }).click();
  await expect(page.getByRole("link", { name: "이 수업 녹음 올리기" })).toHaveAttribute(
    "href",
    "/dashboard/study/course-os/lectures",
  );
});
