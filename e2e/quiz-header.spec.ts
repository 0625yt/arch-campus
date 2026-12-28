import { expect, test } from "@playwright/test";

test("문제를 풀기 시작하면 제목 영역이 한 줄로 접히고, 돌아와도 접혀 있다", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dev/campus-preview?view=quiz");

  const header = page.locator("main header").first();
  const title = page.getByRole("heading", { level: 1 });
  const chooser = page.getByRole("group", { name: "풀이 방식" });
  await expect(chooser).toBeVisible();
  await page.getByRole("radio", { name: "시험처럼 풀기" }).check();
  // Before the first answer the header still tells how long the set is.
  await expect(header).toContainText(/\d+문제, /);

  await page.getByRole("article").getByRole("radio").first().check();
  await expect(chooser).toBeHidden();
  await page.getByRole("button", { name: /다음 문제/ }).click();

  await expect.poll(async () => (await header.boundingBox())?.height ?? 999).toBeLessThan(60);
  await expect(header).not.toContainText(/\d+문제, /);
  await expect(title).toBeInViewport();
  await expect(header).toContainText("시험처럼 풀기");
  await expect(page.getByRole("link", { name: "자료", exact: true })).toBeInViewport();

  await page.reload();
  await expect.poll(async () => (await header.boundingBox())?.height ?? 999).toBeLessThan(60);
});

test("탭을 닫았다 다시 열어도 풀던 답이 남고, 처음부터 다시 풀 수 있다", async ({
  page,
  context,
}) => {
  await page.goto("/dev/campus-preview?view=quiz");
  await page.getByRole("radio", { name: "시험처럼 풀기" }).check();
  await page.getByRole("article").getByRole("radio").first().check();
  await expect(page.getByText("지난번에 풀던 곳부터 이어져요")).toBeHidden();
  await page.close();

  const reopened = await context.newPage();
  await reopened.goto("/dev/campus-preview?view=quiz");
  await expect(reopened.getByText("지난번에 풀던 곳부터 이어져요")).toBeVisible();
  await expect(reopened.getByRole("article").getByRole("radio").first()).toBeChecked();

  await reopened.getByRole("button", { name: "처음부터", exact: true }).click();
  await reopened.getByRole("dialog").getByRole("button", { name: "처음부터", exact: true }).click();
  await expect(reopened.getByRole("group", { name: "풀이 방식" })).toBeVisible();
  await expect(reopened.getByRole("article").getByRole("radio").first()).not.toBeChecked();
});

test("시험 제한 시간이 줄어들고, 다 되면 제출할지 묻고 더 풀 수도 있다", async ({ page }) => {
  await page.clock.install();
  await page.goto("/dev/campus-preview?view=quiz");
  await page.getByRole("radio", { name: "시험처럼 풀기" }).check();
  await page.getByRole("radio", { name: "10분", exact: true }).check();
  await page.clock.runFor(2000);
  await expect(
    page
      .getByText(/9분 5\d초 남음/)
      .filter({ visible: true })
      .first(),
  ).toBeVisible();

  await page.getByRole("article").getByRole("radio").first().check();
  // Time spent only reading is still gone after a reload.
  await page.clock.fastForward(4 * 60_000);
  await page.reload();
  await page.clock.runFor(1500);
  await expect(
    page
      .getByText(/5분 5\d초 남음/)
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await page.clock.fastForward(6 * 60_000);
  await page.clock.runFor(1500);
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("시간이 다 됐어요. 제출할까요?");
  await dialog.getByRole("button", { name: "계속 풀기" }).click();
  await page.clock.runFor(3000);
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("article").getByRole("radio").first()).toBeChecked();
});
