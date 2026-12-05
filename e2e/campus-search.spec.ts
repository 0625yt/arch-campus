import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("전체 검색에서 자료를 다시 찾고 실제 과제 도구로 이동한다", async ({ page }) => {
  test.skip(
    Boolean(process.env.E2E_BASE_URL) && !process.env.E2E_STORAGE_STATE,
    "외부 환경은 로그인 세션 필요",
  );
  const materialId = "10000000-0000-4000-8000-000000000008";
  const materialPath = `/dashboard/study/unassigned/${materialId}`;
  let requests = 0;
  await page.route("**/api/materials/search", async (route) => {
    const body: { query: string } = route.request().postDataJSON();
    if (body.query !== "인지 심리") return route.fulfill({ json: { items: [], more: false } });
    requests += 1;
    if (requests === 1) return route.fulfill({ status: 503 });
    return route.fulfill({
      json: { items: [{ id: materialId, title: "인지 심리 4주차", course_id: null }], more: false },
    });
  });

  await page.goto("/dashboard");
  const trigger = page.getByRole("button", { name: /^검색/ }).filter({ visible: true });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "명령 팔레트" });
  const query = dialog.getByRole("combobox", { name: "전체 검색" });
  await expect(query).toBeFocused();
  await query.fill("인지 심리");
  await expect(dialog.getByRole("status")).toHaveText("자료 검색을 완료하지 못했어요.");
  await dialog.getByRole("button", { name: "다시 검색" }).click();
  const match = dialog.getByRole("option", { name: /인지 심리 4주차/ });
  await expect(match).toHaveAttribute("href", materialPath);
  await expect(match).toContainText("과목 미분류");

  const audit = await new AxeBuilder({ page }).include('[role="dialog"]').analyze();
  expect(
    audit.violations.filter((item) => item.impact === "serious" || item.impact === "critical"),
  ).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await query.fill("보고서");
  const tool = dialog.getByRole("option", { name: /리포트 구조 설계/ });
  await expect(tool).toBeVisible();
  await query.press("Enter");
  await expect(page).toHaveURL(/\/dashboard\/tools\/report-structure$/);
  await expect(dialog).toBeHidden();
});
