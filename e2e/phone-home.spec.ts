import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test("홈은 지금 칸, 오늘 흐름, 다가오는 마감을 한 화면 흐름으로 보여준다", async ({ page }) => {
  const width = page.viewportSize()?.width ?? 1280;
  // Monday 10:00 KST: 자료구조 (09:00–10:30) is on, 확률과 통계 (13:00) comes later.
  await page.clock.setFixedTime(new Date("2026-12-07T01:00:00Z"));
  await page.goto("/dev/campus-preview?demo=1");
  await expect(
    page.getByRole("heading", { level: 1, name: /수업이 30분\s*남았어요/ }),
  ).toBeVisible();

  const now = page.getByRole("region", { name: "지금 수업", exact: true });
  await expect(now.getByRole("heading", { name: "자료구조" })).toBeVisible();
  await expect(now.getByRole("link", { name: "녹음 올리기" })).toBeVisible();

  await expect(page.getByRole("textbox", { name: /일정이나 할 일을 문장으로 적기/ })).toBeVisible();

  const flow = page.getByRole("list", { name: "오늘 수업과 마감" });
  await expect(flow.getByRole("link", { name: /자료구조.*공학관 302/ })).toBeVisible();
  await expect(flow.getByRole("link", { name: /확률과 통계/ })).toBeVisible();

  await expect(page.getByRole("region", { name: "학기 성적 요약" })).toHaveCount(0);
  const deadlines = page.getByRole("list", { name: "다가오는 시험과 마감" });
  await expect(deadlines.getByRole("link").first()).toBeVisible();

  // The weekly timetable only joins the home on wide screens.
  const timetable = page.getByRole("region", { name: "시간표 시간대" });
  if (width >= 1024) await expect(timetable).toBeVisible();
  else await expect(timetable).toBeHidden();

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    width,
  );
});
