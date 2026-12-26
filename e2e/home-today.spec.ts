import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("오늘 화면에서 우선순위와 마감 날짜에 바로 접근한다", async ({ page }) => {
  await page.goto("/dev/campus-preview?view=today-filled");
  const priorities = page.getByRole("region", { name: "지금 확인할 일" });
  const events = page.getByRole("region", { name: "다가오는 일정" });
  await expect(priorities.getByRole("link", { name: /스택 실습 보고서/ })).toHaveAttribute(
    "href",
    "/dashboard/study/preview-structures",
  );
  const deadline = events.getByRole("link", { name: /스택 실습 보고서/ });
  await expect(deadline).toContainText("23:59");
  await expect(deadline).toContainText("LMS 과제함");
  await expect(deadline).toHaveAttribute("href", "/dashboard/calendar?scale=day&date=2026-09-11");
  const boxes = await Promise.all([priorities.boundingBox(), events.boundingBox()]);
  expect(boxes[0]).not.toBeNull();
  expect(boxes[1]).not.toBeNull();
  if (page.viewportSize()!.width >= 768) {
    expect(boxes[0]!.x + boxes[0]!.width).toBeLessThan(boxes[1]!.x);
  } else {
    expect(boxes[0]!.y + boxes[0]!.height).toBeLessThan(boxes[1]!.y);
  }
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  // Cards fade to the dark background, so measure the colours once they have settled.
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
  const results = await new AxeBuilder({ page })
    .include("main")
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    results.violations.filter((item) => item.impact === "serious" || item.impact === "critical"),
  ).toEqual([]);
});
