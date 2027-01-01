import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.beforeEach(() => {
  const base = process.env.E2E_BASE_URL;
  test.skip(
    Boolean(base && !["localhost", "127.0.0.1"].includes(new URL(base).hostname)),
    "개발용 예시 데이터로만 검증",
  );
});

test("공부 공간에서 강의실 검색과 분류 전환 후 과목을 찾는다", async ({ page }) => {
  await page.goto("/dev/campus-preview?view=study");
  const library = page.getByRole("region", { name: /공부할 과목/ });
  // Every course is a tower with its name as a button; the picked one is told in full below.
  const towers = library.getByRole("list", { name: "과목 고르기" }).getByRole("button");
  const tower = (name: string) => towers.filter({ hasText: name });
  const searchBox = page.getByRole("textbox", { name: "과목 검색어" });
  await page.getByRole("button", { name: "과목 검색" }).click();
  await expect(towers).toHaveCount(6);
  const termSelect = page.getByRole("combobox", { name: "공부할 학기" });
  await termSelect.selectOption({ label: "학기 미지정" });
  await expect(tower("시각문화 읽기")).toBeVisible();
  await searchBox.fill("박교수 405");
  await expect(towers).toHaveCount(1);
  await searchBox.fill("");
  await expect(library.getByRole("link", { name: "시간표 등록" })).toHaveAttribute(
    "href",
    "/dashboard/calendar/import?kind=timetable",
  );
  await termSelect.selectOption("2026-spring");
  await expect(towers).toHaveCount(2);
  await expect(tower("알고리즘 기초")).toBeVisible();
  await expect(tower("자료구조")).toHaveCount(0);
  await termSelect.selectOption("2026-fall");
  await expect(towers).toHaveCount(6);
  await searchBox.fill("공학관 302");
  await expect(towers).toHaveCount(1);
  await expect(tower("자료구조")).toBeVisible();
  await page.getByRole("button", { name: "검색 닫기" }).click();
  await expect(page.getByRole("button", { name: "과목 검색" })).toBeFocused();
  await page.getByRole("button", { name: "개인 공부 1", exact: true }).click();
  await expect(towers).toHaveCount(1);
  await expect(tower("정보처리기사")).toBeVisible();
  await page.getByRole("button", { name: "과목 검색" }).click();
  await searchBox.fill("없는과목");
  await expect(page.getByRole("heading", { name: "찾는 과목이 없어요" })).toBeVisible();
  await page.getByRole("button", { name: "검색 초기화" }).click();
  await expect(towers).toHaveCount(6);
  await tower("자료구조").click();
  await expect(tower("자료구조")).toHaveAttribute("aria-pressed", "true");
  await expect(library.getByRole("link", { name: "자료구조", exact: true })).toHaveAttribute(
    "href",
    "/dashboard/study/preview-structures",
  );
  await tower("캡스톤 프로젝트").click();
  await expect(library.getByRole("link", { name: "캡스톤 프로젝트", exact: true })).toHaveAttribute(
    "href",
    "/dashboard/study/preview-project",
  );
  await expect(library.getByRole("link", { name: "자료 넣기" })).toHaveAttribute(
    "href",
    "/dashboard/study/preview-project#upload-zone",
  );
  await library.getByRole("button", { name: "주제 추가", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "개인 공부 주제 추가" })).toBeVisible();
});

test("공부 공간의 모바일·다크·동작 줄이기 접근성", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dev/campus-preview?view=study");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const check = async () => {
    const widths = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    expect(widths[0]).toBeLessThanOrEqual(widths[1] + 1);
    const result = await new AxeBuilder({ page })
      .include("main")
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(
      result.violations.filter((item) => item.impact === "serious" || item.impact === "critical"),
    ).toEqual([]);
  };
  await check();
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  await check();
});

test("오늘 할 일 페이지가 404 없이 열리고 빈 상태의 다음 행동이 유효하다", async ({ page }) => {
  await page.goto("/dashboard/today");
  await expect(page.getByRole("heading", { name: "오늘의 우선순위", exact: true })).toBeVisible();
  await expect(page.getByText("This page could not be found.")).toHaveCount(0);
  await page.goto("/dev/campus-preview?view=today");
  await expect(page.getByRole("link", { name: /내 과목에서 공부 이어가기/ })).toHaveAttribute(
    "href",
    "/dashboard/study",
  );
  await expect(page.getByRole("link", { name: /강의계획서에서 일정 가져오기/ })).toHaveAttribute(
    "href",
    "/dashboard/calendar/import?kind=syllabus",
  );
});
