import { expect, test } from "@playwright/test";

test("등록된 시간표를 펼치고 과목 자료 진입을 확인할 수 있다", async ({ page }) => {
  const hydrationErrors: string[] = [];
  page.on("pageerror", (error) => {
    if (/hydration/i.test(error.message)) hydrationErrors.push(error.message);
  });
  await page.clock.setFixedTime(new Date("2026-09-10T00:30:00Z"));
  await page.goto("/dev/campus-preview");
  // The home leads with the date at every width.
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: /월요일|화요일|수요일|목요일|금요일|토요일|일요일/,
    }),
  ).toBeVisible();
  const next = page.getByRole("region", { name: "다음 수업", exact: true });
  await expect(next.getByRole("heading", { name: "인터랙션 디자인" })).toBeVisible();
  await expect(next.getByText("디자인관 201").first()).toBeVisible();
  await expect(next.getByRole("link", { name: "과목 자료" })).toHaveAttribute(
    "href",
    "/dashboard/study/preview-design",
  );
  // The weekly timetable joins the home at 1024px and up.
  if ((page.viewportSize()?.width ?? 1280) < 1024) return;
  const clock = await page.getByTitle("현재 시각 · 한국 시간").boundingBox();
  const grid = await page.getByRole("region", { name: "시간표 시간대" }).boundingBox();
  expect(clock && grid && clock.y + clock.height <= grid.y).toBe(true);
  const classButton = page.getByRole("button", { name: /^자료구조 09:00/ }).first();
  await expect(classButton).toBeVisible();
  const bounds = await classButton.boundingBox();
  expect(bounds?.height).toBeGreaterThan(24);
  await classButton.click();
  const sheet = page.getByRole("dialog", { name: "자료구조 상세" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("link", { name: /강의로 들어가기/ })).toHaveAttribute(
    "href",
    /dashboard\/study\//,
  );
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  const today = page.getByRole("button", { name: "오늘만", exact: true });
  await today.click();
  await expect(today).toHaveAttribute("aria-pressed", "true");
  await expect(classButton).toBeHidden();
  await expect(page.getByRole("button", { name: /^인터랙션 디자인 10:00/ })).toBeVisible();
  await page.getByRole("button", { name: "한 주", exact: true }).click();
  await expect(classButton).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width + 1,
  );
  expect(hydrationErrors).toEqual([]);
});
