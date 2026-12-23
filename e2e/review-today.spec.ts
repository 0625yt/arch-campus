import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.beforeEach(() => {
  const base = process.env.E2E_BASE_URL;
  test.skip(
    Boolean(base && !["localhost", "127.0.0.1"].includes(new URL(base).hostname)),
    "개발용 예시 데이터로만 검증",
  );
});

const graded = {
  questionId: 1,
  kind: "multiple-choice",
  correct: true,
  answer: "B",
  submitted: "B",
  explanation: "나머지는 7가지이고 수는 8개라 비둘기집 원리로 같은 나머지가 생겨요.",
  evidence: "n+1개의 물건을 n개의 상자에 넣으면 한 상자에는 두 개 이상이 들어간다.",
  evidencePage: null,
};

test("오늘 복습: 섞인 보기로 다시 풀고, 비슷한 새 문제를 만들고, 남은 묶음으로 이어간다", async ({
  page,
}) => {
  let twinCalls = 0;
  await page.route("**/api/review/twins", async (route) => {
    twinCalls++;
    await route.fulfill({ json: { ok: true, made: 1, skipped: 0 } });
  });
  await page.route("**/api/quiz/*/grade-one", (route) =>
    route.fulfill({ json: { ok: true, attemptId: "attempt-1", result: graded } }),
  );
  await page.route("**/api/quiz/*/submit", (route) =>
    route.fulfill({
      json: {
        ok: true,
        attemptId: "attempt-1",
        score: 1,
        total: 1,
        results: [graded],
        watermark: "이 자료는 학습 보조용이며, 직접 풀고 원문과 해설을 확인하세요.",
      },
    }),
  );

  await page.goto("/dev/review-today-preview");
  await expect(page.getByRole("heading", { name: "오늘 복습", exact: true })).toBeVisible();
  await expect(page.getByText("9문제", { exact: true })).toBeVisible();
  await expect(page.getByText("어제 틀린 문제", { exact: true })).toBeVisible();
  await expect(page.getByText("시험 범위")).toBeVisible();

  // Labels follow screen position even though the options are shuffled.
  const labels = page.locator("label:has(input[type=radio]) > span.wght-620");
  await expect(labels).toHaveText(["A.", "B.", "C.", "D."]);

  // Twins are made only on tap.
  expect(twinCalls).toBe(0);
  await page.getByRole("button", { name: "비슷한 새 문제 1개 만들기" }).click();
  await expect.poll(() => twinCalls).toBe(1);

  await page.getByText("나머지가 같은 두 수가 반드시 있다").click();
  await page.getByRole("button", { name: "확인", exact: true }).click();
  await expect(page.getByRole("button", { name: "결과 보기" })).toBeVisible();
  await page.getByRole("button", { name: "결과 보기" }).click();

  const next = page.getByRole("link", { name: "오늘 남은 문제 이어서" });
  await expect(next).toHaveAttribute("href", "/dashboard/review/today");
  // In today's session a miss comes back tomorrow, so no instant "오답만 다시 풀기".
  await expect(page.getByRole("link", { name: /오답 .*다시 풀기/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /비슷한 새 문제 · 이산수학 5장/ })).toHaveAttribute(
    "href",
    `/dashboard/review/today?block=${encodeURIComponent("twin:00000000-0000-4000-8000-0000000000e2")}`,
  );

  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.filter((v) => v.impact === "critical")).toEqual([]);
});

test("오늘 몫을 다 풀면 다음 날짜를 알려 준다", async ({ page }) => {
  await page.goto("/dev/review-today-preview?empty=1");
  await expect(
    page.getByRole("heading", { name: "오늘 복습을 다 했어요" }),
  ).toBeVisible();
  await expect(page.getByText(/다음 문제는 12월 23일/)).toBeVisible();
});
