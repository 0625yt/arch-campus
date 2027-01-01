import { expect, test } from "@playwright/test";

test("시간표에서 강의실을 확인하고 기존 강의 수정으로 이어진다", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const at = "2026-09-10T00:30:00Z";
  await page.clock.setFixedTime(new Date(at));
  await page.goto(`/dev/campus-preview?at=${at}`);
  const week = page.getByRole("region", { name: "이번 주 시간표" });
  await week.getByRole("button", { name: "9월 7일 월요일", exact: true }).click();
  await week.getByRole("button", { name: /^자료구조, 9:00.*공학관 302/ }).click();
  await expect(week.getByText("공학관 302")).toBeVisible();
  await week.getByRole("button", { name: "수업 정보" }).click();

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

test("수업이 끝나면 블록의 색이 옅어지고 남은 일정으로 넘어간다", async ({ page }) => {
  const at = "2026-09-07T01:29:00Z"; // Monday 10:29 KST, a minute before 자료구조 ends
  await page.clock.install({ time: new Date(at) });
  await page.goto(`/dev/campus-preview?at=${at}`);
  const week = page.getByRole("region", { name: "이번 주 시간표" });
  await expect(week.getByRole("heading", { name: "오늘 2개 남았어요" })).toBeVisible();
  await expect(week.getByRole("link", { name: "녹음 올리기" })).toHaveAttribute(
    "href",
    "/dashboard/study/preview-structures/lectures",
  );
  await page.clock.fastForward(60_000);
  await expect(week.getByRole("heading", { name: "오늘 1개 남았어요" })).toBeVisible();
  await expect(week.getByRole("button", { name: /^자료구조.*끝남$/ })).toBeVisible();
  await expect(week.getByRole("heading", { name: "확률과 통계" })).toBeVisible();
});

test("동작 줄이기 설정에서는 블록이 움직이지 않고 바로 놓인다", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dev/campus-preview");
  const week = page.getByRole("region", { name: "이번 주 시간표" });
  await week.getByRole("button", { name: /월 \d+일 화요일$/ }).click();
  const names = week.getByRole("list", { name: "하루 일정" });
  await expect(names.getByRole("button").first()).toBeVisible();
  const look = () =>
    names.evaluate((list) =>
      [...list.children].map((item) => (item as HTMLElement).getBoundingClientRect().top),
    );
  // Names stand in a plain list until the picture is there.
  await expect(week.locator('[data-state="ready"], [data-state="flat"]')).toBeVisible();
  await page.waitForTimeout(300);
  const first = await look();
  await page.waitForTimeout(300);
  expect(await look()).toEqual(first);
});
