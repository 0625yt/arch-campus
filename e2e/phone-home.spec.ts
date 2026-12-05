import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test("휴대폰 홈은 오늘 수업과 다가오는 마감을 첫 화면에 보여준다", async ({ page }) => {
  const width = page.viewportSize()?.width ?? 1280;
  // Monday 10:00 KST: 자료구조 (09:00–10:30) is on, 확률과 통계 (13:00) comes later.
  await page.clock.setFixedTime(new Date("2026-12-07T01:00:00Z"));
  await page.goto("/dev/campus-preview?demo=1");
  const today = page.getByRole("region", { name: "오늘 할 일", exact: true });
  if (width >= 640) {
    await expect(today).toBeHidden();
    await expect(page.getByRole("region", { name: "학기 성적 요약" })).toBeVisible();
    return;
  }
  await expect(page.getByRole("heading", { name: "오늘", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "학기 성적 요약" })).toBeHidden();
  const list = today.getByRole("list", { name: "오늘 수업과 마감" });
  const statistics = list.getByRole("link", { name: /13:00.*확률과 통계/ });
  await expect(list.getByRole("link", { name: /09:00.*자료구조.*공학관 302/ })).toBeVisible();
  await expect(statistics).toBeInViewport();
  await expect(
    today.getByRole("list", { name: "다가오는 시험과 마감" }).getByRole("link").first(),
  ).toBeInViewport();
});
