import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test("홈은 시간표, 지금 칸, 다가오는 마감을 한 화면 흐름으로 보여준다", async ({ page }) => {
  const width = page.viewportSize()?.width ?? 1280;
  // Monday 10:00 KST: 자료구조 (09:00–10:30) is on, 확률과 통계 (13:00) comes later.
  await page.clock.setFixedTime(new Date("2026-12-07T01:00:00Z"));
  await page.goto("/dev/campus-preview?demo=1");
  await expect(page.getByRole("heading", { level: 1, name: /12월 7일/ })).toBeVisible();

  const now = page.getByRole("region", { name: "지금 수업", exact: true });
  await expect(now.getByRole("heading", { name: "자료구조" })).toBeVisible();
  await expect(now.getByRole("link", { name: "녹음 올리기" })).toBeVisible();

  await expect(page.getByRole("textbox", { name: /일정이나 할 일을 문장으로 적기/ })).toBeVisible();

  await expect(page.getByRole("region", { name: "학기 성적 요약" })).toHaveCount(0);
  const deadlines = page.getByRole("list", { name: "다가오는 시험과 마감" });
  await expect(deadlines.getByRole("link").first()).toBeVisible();

  // Every width opens on the whole week, with today's column wide enough for times and rooms.
  const week = page.getByRole("region", { name: "이번 주 시간표" });
  await expect(week).toBeInViewport();
  const monday = week.getByRole("button", { name: "12월 7일 월요일" });
  await expect(monday).toHaveAttribute("aria-current", "date");
  await expect(monday).toHaveAttribute("aria-pressed", "true");
  await expect(week.getByText("공학관 302", { exact: true })).toHaveCount(1);
  await expect(
    week.getByRole("button", { name: "자료구조, 09:00부터 10:30까지, 공학관 302, 지금 수업" }),
  ).toBeVisible();
  // Every course name shows in full.
  const cut = await week.locator("li button").evaluateAll((blocks) =>
    blocks
      .filter((block) => {
        const name = block.querySelector("span span") as HTMLElement;
        return (
          name.getBoundingClientRect().bottom > block.getBoundingClientRect().bottom ||
          name.scrollWidth > name.clientWidth
        );
      })
      .map((block) => block.textContent),
  );
  expect(cut).toEqual([]);
  await week
    .getByRole("button", { name: /확률과 통계/ })
    .first()
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  // Another day opens in place, and today closes.
  const tuesday = week.getByRole("button", { name: "12월 8일 화요일" });
  await tuesday.click();
  await expect(tuesday).toHaveAttribute("aria-pressed", "true");
  await expect(week.getByText("공학관 302", { exact: true })).toHaveCount(0);

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    width,
  );
});
