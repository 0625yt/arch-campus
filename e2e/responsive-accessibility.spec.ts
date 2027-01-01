import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

async function expectNoHorizontalOverflow(page: Page) {
  const metrics = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    page: document.documentElement.scrollWidth,
  }));
  expect(
    metrics.page,
    `가로 오버플로: ${metrics.page}px > ${metrics.viewport}px`,
  ).toBeLessThanOrEqual(metrics.viewport + 1);
}

async function expectNoSeriousAccessibilityViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    // 화면에서만 보이는 장식용 예시 그림(aria-hidden, 같은 내용은 글로 제공)은 대비 검사에서 뺀다.
    .exclude("[data-illustration]")
    .analyze();
  const blocking = results.violations.filter(
    (violation) => violation.impact === "critical" || violation.impact === "serious",
  );
  expect(
    blocking,
    blocking
      .map(
        (violation) =>
          `${violation.id}: ${violation.help}\n${violation.nodes.map((node) => node.target.join(" ")).join("\n")}`,
      )
      .join("\n\n"),
  ).toEqual([]);
}

test("로그인 화면은 세 기기에서 깨지지 않고 접근 가능하다", async ({ page }) => {
  await page.goto("/login");
  await expect(page.locator("main")).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoSeriousAccessibilityViolations(page);

  await page.evaluate(() => localStorage.setItem("arch-theme", "dark"));
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoSeriousAccessibilityViolations(page);
});

test("랜딩의 고정 스크롤 장면과 실제 화면 모음은 세 기기에서 깨지지 않는다", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: /그런데 학기 관리는.*아직 손으로/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /자료 한 장이.*학기 전체가 됩니다/ }),
  ).toBeAttached();
  await expect(page.getByRole("heading", { name: /채팅창은 다음 주의/ })).toBeAttached();
  await expect(page.getByRole("heading", { name: /편한 방법으로/ })).toBeAttached();
  // 히어로 등장 애니메이션 중간의 반투명 글자를 대비 오류로 읽지 않도록 끝까지 기다린다.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Number.POSITIVE_INFINITY)
        .map((a) => a.finished.catch(() => {})),
    ),
  );
  await expectNoHorizontalOverflow(page);
  await expectNoSeriousAccessibilityViolations(page);

  // 단계 버튼으로 이동하면 그 단계가 현재 단계가 된다 (키보드·스크린리더 경로).
  const story = page.locator("#story");
  await story.scrollIntoViewIfNeeded();
  const lastStep = story.getByRole("button", { name: /잊을 때쯤 다시 나와요/ });
  await page.evaluate(() => {
    const s = document.getElementById("story");
    if (!s) return;
    // A glide still under way would carry the next jump past its section.
    const top = s.offsetTop + (s.offsetHeight - window.innerHeight) * 0.9;
    window.scrollTo({ top, behavior: "instant" });
  });
  // The list on a computer, the names on the blocks on a phone.
  await expect(
    lastStep.and(story.locator('[aria-current="step"], [aria-pressed="true"]')).first(),
  ).toBeVisible();
  await expectNoHorizontalOverflow(page);

  const highlights = page.locator("#highlights");
  // Where the "실제 화면" link of the top bar lands, clear of that bar.
  await highlights.evaluate((section) =>
    section.scrollIntoView({ block: "start", behavior: "instant" }),
  );
  await expect(highlights.getByRole("img", { name: /강의자료 요약과 문제 만들기/ })).toBeAttached();
  await expectNoHorizontalOverflow(page);

  await page.getByRole("button", { name: "다크 모드로 전환" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expectNoHorizontalOverflow(page);
  await page.evaluate(async () => {
    await Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation instanceof CSSTransition)
        .map((animation) => animation.finished.catch(() => {})),
    );
  });
  await expectNoSeriousAccessibilityViolations(page);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect
    .poll(() => page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior))
    .toBe("auto");
});

test("로그인 후 홈과 문제 생성 진입이 세 기기에서 유지된다", async ({ page }) => {
  test.skip(
    !process.env.E2E_STORAGE_STATE,
    "E2E_STORAGE_STATE가 있을 때 로그인 흐름까지 검사합니다.",
  );

  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { level: 1, name: /^오늘$/ })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoSeriousAccessibilityViolations(page);

  await page.goto(`/dashboard/grades?term=${process.env.E2E_GRADE_TERM ?? "2026-fall"}`);
  await expect(page.getByRole("heading", { name: "내 성적" })).toBeVisible();
  const courseRow = page.getByRole("article").filter({ hasText: "검증 강의" });
  await expect(courseRow).toContainText("B+");
  // Grades save on change; put the original value back so the fixture stays the same.
  const grade = courseRow.getByLabel("검증 강의 성적");
  await grade.selectOption("A0");
  await expect(courseRow.getByText("저장됨")).toBeVisible();
  await grade.selectOption("B+");
  await expect(courseRow.getByText("저장 중")).toBeVisible();
  await expect(courseRow.getByText("저장됨")).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoSeriousAccessibilityViolations(page);

  await page.goto("/dashboard/quiz");
  await expect(page.getByRole("heading", { name: /내 문제/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "새 문제" })).toBeVisible();
  const quizTerm = page.getByLabel("문제를 볼 학기");
  await expect(quizTerm).toBeVisible();
  await quizTerm.selectOption(process.env.E2E_GRADE_TERM ?? "2026-fall");
  await expect(page).toHaveURL(/\/dashboard\/quiz\?term=/);
  await expectNoHorizontalOverflow(page);
  await expectNoSeriousAccessibilityViolations(page);
});
