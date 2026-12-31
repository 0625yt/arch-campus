import { expect, test } from "@playwright/test";

const theme = () => document.documentElement.dataset.theme ?? "light";
const bar = () => document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content;

test("follows the device until the student picks, and again when they ask for it", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/dashboard/settings");
  expect(await page.evaluate(theme)).toBe("dark");
  expect(await page.evaluate(bar)).toBe("#0f1115");
  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(() => page.evaluate(theme)).toBe("light");

  const modes = page.getByRole("group", { name: "화면 모드" });
  await expect(modes.getByRole("button", { name: "기기 설정" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await modes.getByRole("button", { name: "어둡게" }).click();
  await page.reload();
  expect(await page.evaluate(theme)).toBe("dark");

  await modes.getByRole("button", { name: "기기 설정" }).click();
  await expect.poll(() => page.evaluate(theme)).toBe("light");
  expect(await page.evaluate(bar)).toBe("#fafafa");
  expect(await page.locator('meta[name="theme-color"]').count()).toBe(1);
});

test("shows the picked mode as chosen when the browser refuses to store it", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.addInitScript(() => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "arch-theme") throw new DOMException("full", "QuotaExceededError");
      setItem.call(this, key, value);
    };
  });
  await page.goto("/dashboard/settings");
  const dark = page
    .getByRole("group", { name: "화면 모드" })
    .getByRole("button", { name: "어둡게" });
  await expect(dark).toHaveAttribute("aria-pressed", "false");
  // Phones have no button in the top bar, only the choice here.
  const topBar = page.getByRole("button", { name: "다크 모드로 전환" }).first();
  await ((await topBar.isVisible()) ? topBar : dark).click();
  await expect.poll(() => page.evaluate(theme)).toBe("dark");
  await expect(dark).toHaveAttribute("aria-pressed", "true");
});
