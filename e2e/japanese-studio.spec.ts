import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.beforeEach(() => {
  test.skip(Boolean(process.env.E2E_BASE_URL), "개발 인증 경로로 검증");
});

test("도구에서 일본어 과정 진입, 역할 연습, 완료, 이어서 학습, 복습", async ({ page }) => {
  await page.goto("/dashboard/tools?filter=어학");
  await page.getByRole("link", { name: /일본어 스튜디오/ }).click();
  await expect(page.getByRole("heading", { name: "일본어 스튜디오" })).toBeVisible();

  const lesson = page.getByRole("article");
  await expect(lesson.getByRole("heading", { name: "첫인사와 내 이름" })).toBeVisible();
  const dialogue = page.getByRole("region", { name: "예제 대화" });
  await expect(dialogue.getByText("はじめまして。ゆなです。", { exact: true })).toBeVisible();
  await dialogue.getByRole("button", { name: "한국어 가리기" }).click();
  await expect(dialogue.getByText("처음 뵙겠습니다. 아오이입니다.")).toHaveCount(0);
  await dialogue.getByRole("button", { name: "역할 연습" }).click();
  await expect(dialogue.getByText("はじめまして。あおいです。", { exact: true })).toHaveCount(0);
  await dialogue.getByRole("button", { name: "내 차례 · 모범 대사 보기" }).first().click();
  await expect(dialogue.getByText("はじめまして。あおいです。", { exact: true })).toBeVisible();

  const complete = page.getByRole("button", { name: "이번 주 완료" });
  await expect(complete).toBeDisabled();
  const checks = page.getByRole("region", { name: "보지 않고 떠올리기" });
  await checks.getByRole("button", { name: "学生", exact: true }).click();
  await expect(checks.getByText(/아직 맞지 않아요/)).toBeVisible();
  await checks.getByRole("button", { name: "私", exact: true }).click();
  await checks.getByRole("button", { name: "私は学生です。", exact: true }).click();
  await checks.getByRole("button", { name: "처음 뵙겠습니다. 아오이입니다.", exact: true }).click();
  await expect(complete).toBeDisabled();
  await page.getByRole("checkbox", { name: "내 상황에 맞게 말해 보거나 써 봤어요." }).check();
  await complete.click();
  await expect(page.getByText("1 / 52주 완료")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "상대 소개를 듣고 확인하기" })).toBeVisible();
  await page.getByRole("button", { name: "복습 7", exact: true }).click();
  await page.getByRole("button", { name: "정답 보기" }).click();
  await page.getByRole("button", { name: "보통", exact: true }).click();
  await expect(page.getByRole("heading", { name: "오늘의 복습 · 6개" })).toBeVisible();
});

test("가나와 52주 최종 미션이 모바일과 다크 모드에서 열리고 기본 접근성을 지킨다", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dashboard/tools/japanese");
  await page.getByRole("button", { name: "문자 연습", exact: true }).click();
  await expect(page.getByRole("button", { name: "あ 듣기", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "가타카나", exact: true }).click();
  await expect(page.getByRole("button", { name: "ア 듣기", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "ア", exact: true }).click();
  await page.getByRole("button", { name: "다음 문자" }).click();

  await page.getByRole("button", { name: "어휘집", exact: true }).click();
  await page.getByRole("searchbox", { name: "단어·표현 검색" }).fill("としょかん");
  await expect(page.getByText("図書館", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "6주 장면 열기" }).click();
  await expect(page.getByRole("heading", { name: "캠퍼스에서 길 묻기" })).toBeVisible();

  await page.getByRole("button", { name: "52주 지도" }).click();
  await page.getByText("내 생각을 전하는 일본어", { exact: true }).click();
  await page.getByRole("button", { name: /52주 최종 미션/ }).click();
  await expect(
    page.getByRole("heading", { name: "최종 미션: 교류 행사 제안과 질의응답" }),
  ).toBeVisible();
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  const widths = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  expect(widths[0]).toBeLessThanOrEqual(widths[1] + 1);
  const result = await new AxeBuilder({ page })
    .include('[aria-label="일본어 학습 내용"]')
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    result.violations.filter(
      (violation) => violation.impact === "serious" || violation.impact === "critical",
    ),
  ).toEqual([]);
});
