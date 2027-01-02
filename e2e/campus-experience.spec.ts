import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("가입 전 소개에서 단계 버튼으로 요약·문제·복습 장면을 차례로 볼 수 있다", async ({ page }) => {
  await page.goto("/");
  const story = page.locator("#story");
  const steps = [
    "강의자료를 넣으면",
    "핵심이 요약되고",
    "요약은 문제가 되고",
    "잊을 때쯤 다시 나와요",
  ];
  for (const name of steps) {
    // The list on a computer, the names on the blocks on a phone.
    const button = story.getByRole("button", { name: new RegExp(name) }).first();
    await button.click();
    await expect
      .poll(() =>
        button.evaluate((node) => node.ariaCurrent === "step" || node.ariaPressed === "true"),
      )
      .toBe(true);
  }
  await expect(page.getByRole("link", { name: "무료로 시작하기" }).first()).toHaveAttribute(
    "href",
    "/signup",
  );
});

test("내 캠퍼스에서 검색과 계정 설정을 키보드와 터치로 열 수 있다", async ({ page }) => {
  test.skip(
    Boolean(process.env.E2E_BASE_URL) && !process.env.E2E_STORAGE_STATE,
    "외부 환경은 로그인 세션 필요",
  );
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { level: 1, name: /^\d+월 \d+일/ })).toBeVisible();
  const account = page
    .getByRole("button", { name: "내 계정", exact: true })
    .filter({ visible: true });
  await account.click();
  const panel = page.getByRole("dialog", { name: "계정 메뉴" });
  // The panel opens on its first item, the student's own profile.
  const profile = panel.getByRole("link").first();
  await expect(profile).toHaveAttribute("href", "/dashboard/profile");
  await expect(profile).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(account).toBeFocused();
  await account.click();
  await panel.getByRole("button", { name: "다크 모드로 전환" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /^검색/ }).filter({ visible: true }).click();
  await expect(page.getByRole("dialog", { name: "명령 팔레트" })).toBeVisible();
  await page.keyboard.press("Escape");
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    results.violations.filter((item) => item.impact === "serious" || item.impact === "critical"),
  ).toEqual([]);
  const widths = await page.evaluate(() => ({
    viewport: window.innerWidth,
    content: document.documentElement.scrollWidth,
  }));
  expect(widths.content).toBeLessThanOrEqual(widths.viewport + 1);
});

test("가로로 든 휴대폰에서도 계정 메뉴의 마지막 항목까지 접근할 수 있다", async ({ page }) => {
  test.skip(
    Boolean(process.env.E2E_BASE_URL) && !process.env.E2E_STORAGE_STATE,
    "외부 환경은 로그인 세션 필요",
  );
  await page.setViewportSize({ width: 568, height: 320 });
  await page.goto("/dashboard");
  await page
    .getByRole("button", { name: "내 계정", exact: true })
    .filter({ visible: true })
    .click();
  const logout = page.getByRole("button", { name: "로그아웃", exact: true });
  await logout.scrollIntoViewIfNeeded();
  await expect(logout).toBeInViewport();
});
