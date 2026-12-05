import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test("업로드 실패 화면에서 파일별 상황을 제보하고 전송 실패 뒤 재시도할 수 있다", async ({
  page,
}) => {
  const reports: Array<Record<string, unknown>> = [];
  await page.route("**/api/materials/upload-url", (route) =>
    route.fulfill({ status: 500, json: { ok: false, error: "업로드 URL 발급 실패" } }),
  );
  await page.route("**/api/operation-reports", async (route) => {
    reports.push(route.request().postDataJSON());
    if (reports.length === 1) {
      await route.fulfill({ status: 503, json: { error: "제보를 저장하지 못했어요." } });
      return;
    }
    await route.fulfill({ status: 201, json: { ok: true } });
  });
  await page.goto("/dev/campus-preview?view=upload");
  await page.locator('input[type="file"]').setInputFiles({
    name: "운영체제 4주차.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("페이지 교체 알고리즘"),
  });
  await page.getByRole("button", { name: "올리기", exact: true }).click();

  await expect(page.getByText("업로드 실패", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "오류 제보", exact: true }).click();
  await page
    .getByRole("textbox", { name: /오류가 난 상황/ })
    .fill("파일을 선택하고 바로 멈췄어요.");
  const send = page.getByRole("button", { name: "제보 보내기" });
  await send.click();
  await expect(
    page.getByRole("alert").filter({ hasText: "제보를 저장하지 못했어요." }),
  ).toBeVisible();
  await send.click();
  await expect(page.getByRole("status").filter({ hasText: "오류 제보를 보냈어요." })).toBeVisible();
  expect(reports).toHaveLength(2);
  expect(reports[1]).toEqual({
    source: "upload",
    filename: "운영체제 4주차.txt",
    error: "업로드 URL 발급 실패",
    requestId: reports[0].requestId,
    notes: "파일을 선택하고 바로 멈췄어요.",
  });
});
