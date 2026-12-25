import { expect, test } from "@playwright/test";

test("시간표에서 강의실을 확인하고 기존 강의 수정으로 이어진다", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.setFixedTime(new Date("2026-09-10T00:30:00Z"));
  await page.goto("/dev/campus-preview");
  const week = page.getByRole("region", { name: "이번 주 시간표" });
  // The server renders its own day before the client applies the fixed clock.
  await expect(week.locator('time[datetime="09:30"]')).toBeVisible();
  await week.getByRole("button", { name: "9월 7일 월요일" }).click();
  const course = week.getByRole("button", { name: /^자료구조, 09:00/ }).first();
  await expect(course.getByText("공학관 302", { exact: true })).toBeVisible();
  await expect(course).toHaveAccessibleName(/공학관 302/);

  // Thursday's current-time marker must not cover the room in Monday's class.
  const courseBounds = (await course.boundingBox())!;
  const lineBounds = (await week.locator("[data-now-line]").boundingBox())!;
  expect(lineBounds.x).toBeGreaterThan(courseBounds.x + courseBounds.width);
  expect(courseBounds.height).toBeGreaterThan(60);
  await course.click();

  const dialog = page.getByRole("dialog", { name: "자료구조 상세" });
  await dialog.getByRole("button", { name: "강의 수정", exact: true }).click();
  const location = dialog.getByPlaceholder("예: 백마관 201");
  await expect(location).toHaveValue("공학관 302");
  await location.fill("공학관 405");

  let savedLocation: string | undefined;
  await page.route("**/api/courses/preview-structures", async (route) => {
    savedLocation = route.request().postDataJSON().location;
    await route.fulfill({ json: { ok: true } });
  });
  await dialog.getByRole("button", { name: "저장", exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(savedLocation).toBe("공학관 405");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width + 1,
  );
});

test("현재 시각이 수업 위를 지나가고 매분 갱신된다", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-09-07T00:40:00Z") });
  await page.goto("/dev/campus-preview");
  const week = page.getByRole("region", { name: "이번 주 시간표" });
  await expect(week.locator('time[datetime="09:40"]')).toBeVisible();
  const card = (await week.getByRole("button", { name: /^자료구조.*지금 수업/ }).boundingBox())!;
  const line = (await week.locator("[data-now-line]").boundingBox())!;
  expect(line.y).toBeGreaterThan(card.y);
  expect(line.y).toBeLessThan(card.y + card.height);
  await page.clock.fastForward(60_000);
  await expect(week.locator('time[datetime="09:41"]')).toBeVisible();
});

test("동작 줄이기 설정에서는 요일이 움직임 없이 펼쳐진다", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dev/campus-preview");
  const day = page
    .getByRole("region", { name: "이번 주 시간표" })
    .getByRole("button", { name: /금요일$/ });
  await day.click();
  await expect(day).toHaveAttribute("aria-pressed", "true");
  const duration = await day
    .locator("..")
    .evaluate((head) => Number.parseFloat(getComputedStyle(head).transitionDuration));
  expect(duration).toBeLessThan(0.001);
});
