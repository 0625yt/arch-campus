import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("제출 조건은 문서의 근거와 함께 표시하고 점검 기록은 다운로드한다", async ({ page }) => {
  await page.route("**/api/wizards/assignment/submission-review", async (route) => {
    expect(route.request().postData()).toContain("관찰 대상과 기간을 기록한다.");
    await route.fulfill({
      json: {
        checks: [
          {
            requirement: "관찰 대상과 기간을 기록한다.",
            status: "met",
            quote: "학생회관 1층을 일주일 동안 관찰했다.",
            page: 2,
            next: "관찰 날짜를 표에서도 확인하세요.",
          },
          {
            requirement: "줄 간격을 확인한다.",
            status: "uncertain",
            quote: "",
            page: null,
            next: "제출 파일에서 줄 간격을 확인하세요.",
          },
        ],
        checkedAt: "2026-11-22T16:20:00.000Z",
        modelId: "test-model",
      },
    });
  });
  await page.goto("/dashboard/tools/submission-review");
  await page
    .getByRole("textbox", { name: /교수님이 요구한 조건/ })
    .fill("관찰 대상과 기간을 기록한다.\n줄 간격을 확인한다.");
  await page
    .getByRole("textbox", { name: "내가 쓴 문서" })
    .fill("학생회관 1층을 일주일 동안 관찰했다. 하루 오후 네 시에 기록했다.");
  await page.getByRole("button", { name: "제출 전 점검" }).click();
  await expect(page.getByRole("heading", { name: "점검 결과" })).toBeVisible();
  await expect(page.getByText("문서 2쪽")).toBeVisible();
  await expect(page.getByText("확인 필요", { exact: true })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "AI 사용 기록 내려받기" }).click();
  const record = await readFile(await (await download).path(), "utf8");
  expect(record).toContain("test-model");
  expect(record).toContain("학생회관 1층을 일주일 동안 관찰했다.");
});
