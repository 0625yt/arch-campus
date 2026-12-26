import { expect, test } from "@playwright/test";

const menu = 'nav[aria-label="주 메뉴"]:visible';

test("메뉴를 누르면 알약이 바로 옮겨 가고 화면에 가로 넘침이 남지 않는다", async ({ page }) => {
  await page.goto("/dashboard/tools");
  await expect(page.locator(`${menu} [data-lit]`)).toHaveText("도구");
  await page.waitForLoadState("networkidle");

  await page.locator(menu).getByRole("link", { name: "공부" }).click();
  await expect(page.locator(`${menu} [data-lit]`)).toHaveText("공부");
  await expect(page).toHaveURL(/\/dashboard\/study$/);
  await expect(page.locator(menu).getByRole("link", { name: "공부" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  const main = page.locator("[data-dashboard-scroll]");
  await expect
    .poll(() => main.evaluate((element) => element.style.overflowX || "clear"))
    .toBe("clear");
  expect(await main.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
});

test("메뉴로 옮긴 뒤 뒤로 가면 돌아온 메뉴에 알약이 있다", async ({ page }) => {
  await page.goto("/dashboard/tools");
  await page.waitForLoadState("networkidle");
  await page.locator(menu).getByRole("link", { name: "공부" }).click();
  await expect(page).toHaveURL(/\/dashboard\/study$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/dashboard\/tools$/);
  await expect(page.locator(`${menu} [data-lit]`)).toHaveText("도구", { timeout: 2000 });
});

test("누른 버튼은 눌렸다가 원래 크기로 돌아오고, 동작 줄이기에서는 움직이지 않는다", async ({
  page,
}) => {
  const scale = () => {
    return page
      .locator(menu)
      .getByRole("link", { name: "공부" })
      .evaluate((element) => getComputedStyle(element).scale);
  };
  const press = async () => {
    const box = await page.locator(menu).getByRole("link", { name: "공부" }).boundingBox();
    if (!box) throw new Error("menu link is not visible");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
  };

  await page.goto("/dashboard/tools");
  await page.waitForLoadState("networkidle");
  await press();
  await expect.poll(scale).not.toBe("none");
  // Let go elsewhere: the button must still spring back.
  await page.mouse.move(5, 300);
  await page.mouse.up();
  await expect.poll(scale).toBe("none");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await press();
  await page.waitForTimeout(200);
  expect(await scale()).toBe("none");
  await page.mouse.up();
});
