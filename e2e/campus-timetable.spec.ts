import { expect, test } from "@playwright/test";

test("등록된 시간표를 펼치고 과목 자료 진입을 확인할 수 있다", async ({ page }) => {
  const hydrationErrors: string[] = [];
  page.on("pageerror", (error) => {
    if (/hydration/i.test(error.message)) hydrationErrors.push(error.message);
  });
  const at = "2026-09-10T00:30:00Z"; // Thursday 09:30 KST
  await page.clock.setFixedTime(new Date(at));
  await page.goto(`/dev/campus-preview?at=${at}`);
  await expect(page.getByRole("heading", { level: 1, name: /목요일/ })).toBeAttached();
  const week = page.getByRole("region", { name: "이번 주 시간표" });
  await expect(week.getByRole("heading", { name: "인터랙션 디자인" })).toBeVisible();
  await expect(week.getByText("디자인관 201")).toBeVisible();
  await expect(week.getByRole("link", { name: "과목 자료" })).toHaveAttribute(
    "href",
    "/dashboard/study/preview-design",
  );
  await week.getByRole("button", { name: "9월 7일 월요일", exact: true }).click();
  await week.getByRole("button", { name: /^자료구조, 9:00/ }).click();
  await week.getByRole("button", { name: "수업 정보" }).click();
  const sheet = page.getByRole("dialog", { name: "자료구조 상세" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("link", { name: /강의로 들어가기/ })).toHaveAttribute(
    "href",
    /dashboard\/study\//,
  );
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width + 1,
  );
  expect(hydrationErrors).toEqual([]);
});
