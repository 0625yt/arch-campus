import { expect, test } from "@playwright/test";
import { emptyExamProfile } from "../src/lib/course-exam";
import type { InstructionProposalT } from "../src/lib/exam-instructions";

test.use({ serviceWorkers: "block" });

test("교수님 안내를 붙여넣고 누락 조건만 고쳐 시험 설정을 저장한다", async ({ page }) => {
  const notice = "시험은 50분, 총 8점입니다. 3주차 범위의 설명 문제 1문항(8점)이 나옵니다.";
  const proposal: InstructionProposalT = {
    summary: "3주차 설명 문제, 50분, 총 8점",
    totalPoints: 8,
    timeMinutes: 50,
    compositionBasis: "questions",
    composition: {
      mode: "counts",
      total: 1,
      values: { "multiple-choice": 0, "short-answer": 0, essay: 1 },
    },
    additionalRequest: "3주차 자료를 사용합니다.",
    conditions: [
      {
        quote: "3주차",
        interpretation: "4주차도 포함합니다.",
        category: "global",
        needsClarification: true,
      },
    ],
    items: [
      {
        number: 1,
        label: "핵심 개념 설명",
        points: 8,
        answerFormat: null,
        sourceRequirement: "3주차",
        cognitiveLevel: "understand",
        topic: "",
        quote: "3주차 범위의 설명 문제",
      },
    ],
    unresolved: ["1번 문항 답안 형식 확인"],
  };
  let profile = emptyExamProfile();
  let saves = 0;
  let analyses = 0;
  const materialId = "20000000-0000-4000-8000-000000000011";
  await page.route("**/api/courses/preview-course/exam-profile", async (route) => {
    if (route.request().method() === "PUT") {
      saves += 1;
      profile = { ...route.request().postDataJSON(), revision: profile.revision + 1 };
    }
    await route.fulfill({
      json: {
        ok: true,
        profile,
        materials: [{ id: materialId, title: "3주차 정리.pdf", readable: true }],
      },
    });
  });
  await page.route("**/api/courses/preview-course/exam-sets", (route) =>
    route.fulfill({ json: { ok: true, exams: [] } }),
  );
  await page.route("**/api/courses/preview-course/exam-instructions", async (route) => {
    analyses += 1;
    expect(route.request().postDataJSON()).toEqual({ text: notice });
    await route.fulfill({
      json: { ok: true, text: notice, proposal, warnings: proposal.unresolved },
    });
  });

  await page.goto("/dev/campus-preview?view=exam");
  const composer = page.getByRole("textbox", { name: "교수님 안내 원문" });
  await expect(composer).toBeInViewport({ ratio: 1 });
  const characters = page
    .getByRole("region", { name: "교수님 공지 원문", exact: true })
    .locator("span[style*='--character']");
  await expect(characters.first()).not.toHaveCSS("animation-name", "none");
  await expect(characters.nth(1)).toHaveCSS("animation-delay", "0.142s");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(characters.first()).toHaveCSS("animation-name", "none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(page.getByRole("button", { name: "공지 분석하기" })).toBeInViewport({ ratio: 1 });
  const sourcePanel = page.getByRole("region", { name: "교수님 공지 원문", exact: true });
  const settings = page.getByRole("region", { name: "시험 설정값" });
  for (const label of ["시험 범위", "출제 포인트", "문제 형식", "시험 시간", "총점"]) {
    await expect(settings.getByText(label, { exact: true })).toBeVisible();
  }
  await expect(settings.getByText("값 없음", { exact: true })).toHaveCount(5);
  const sourceBox = await sourcePanel.boundingBox();
  const settingsBox = await settings.boundingBox();
  if (page.viewportSize()!.width >= 720) {
    expect(sourceBox!.x + sourceBox!.width).toBeLessThan(settingsBox!.x);
    await expect
      .poll(async () => {
        const [sourcePosition, settingsPosition] = await Promise.all([
          sourcePanel.boundingBox(),
          settings.boundingBox(),
        ]);
        return Math.abs(sourcePosition!.y - settingsPosition!.y);
      })
      .toBeLessThan(1);
  } else {
    expect(sourceBox!.y + sourceBox!.height).toBeLessThan(settingsBox!.y);
  }
  await expect(page.getByRole("heading", { name: "연습 문제 준비" })).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "시험 선택" })).toHaveCount(0);
  await expect(page.locator("[data-exam-editor] textarea")).toHaveCount(1);
  await composer.fill(notice);
  await page.reload();
  await expect(composer).toHaveValue(notice);
  await page.getByRole("button", { name: "공지 분석하기" }).click();
  const draft = settings.getByRole("form", { name: "시험 설정 초안" });
  await expect(sourcePanel.getByRole("region", { name: "공지 원문 내용" })).toHaveText(notice);
  await expect(settings.getByText("50분", { exact: true })).toBeVisible();
  await expect(settings.getByText("총 8점", { exact: true })).toBeVisible();
  await expect(draft.getByLabel("제한 시간 (분)")).toBeHidden();
  await draft.getByText("세부 항목 수정", { exact: true }).click();
  await expect(draft.getByLabel("제한 시간 (분)")).toHaveValue("50");
  await expect(draft.getByLabel("총점", { exact: true })).toHaveValue("8");
  await expect(draft.getByText("1번 문항 답안 형식 확인")).toBeVisible();
  await draft.getByText("1번 · 핵심 개념 설명", { exact: true }).click();
  await draft.getByRole("combobox", { name: "답안 형식", exact: true }).selectOption("paragraph");
  await draft.getByLabel("범위·제외 조건과 추가 요청").fill("3주차만 준비합니다.");
  await draft.getByRole("button", { name: "확인된 내용 반영" }).click();
  expect(saves).toBe(0);
  expect(analyses).toBe(1);

  await expect(settings).toContainText("50분");
  await expect(settings.getByText("총 8점", { exact: true })).toBeVisible();
  await expect(settings).toContainText("서술형 1문항");
  await expect(settings).toContainText("3주차만 준비합니다.");
  await expect(page.getByRole("textbox", { name: "교수님 안내 원문" })).toHaveCount(0);
  await expect(settings).not.toContainText("4주차도 포함합니다.");
  await settings.getByRole("button", { name: "설정 저장" }).click();
  await expect(settings.getByText("시험 설정을 저장했어요.")).toBeVisible();
  expect(profile.items[0]).toMatchObject({
    answerFormat: "paragraph",
    materialIds: [materialId],
  });
  expect(profile.defaultRequest).toBe("3주차만 준비합니다.");
  expect(profile.examRequest).toBe("");
  await page.reload();
  await expect(settings).toContainText("저장됨");
  await expect(sourcePanel.getByRole("region", { name: "공지 원문 내용" })).toHaveText(notice);
  await expect(settings.getByText("3주차만 준비합니다.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "공지 수정" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
});

test("명확한 안내문은 확인 단계 없이 설정에 채우고 저장 전 기존 조건을 보존한다", async ({
  page,
}) => {
  const notice = "시험 제한 시간은 45분으로 변경합니다.";
  const profile = {
    ...emptyExamProfile(),
    revision: 2,
    professorInstructions: "총 10점입니다.",
    defaultRequest: "3주차 자료를 사용합니다.",
    totalPoints: 10,
  };
  let puts = 0;
  await page.route("**/api/courses/preview-course/exam-profile", (route) => {
    if (route.request().method() === "PUT") puts += 1;
    return route.fulfill({ json: { ok: true, profile, materials: [] } });
  });
  await page.route("**/api/courses/preview-course/exam-sets", (route) =>
    route.fulfill({ json: { ok: true, exams: [] } }),
  );
  await page.route("**/api/courses/preview-course/exam-instructions", (route) =>
    route.fulfill({
      json: {
        ok: true,
        text: notice,
        warnings: [],
        proposal: {
          summary: "시험 제한 시간 45분",
          totalPoints: null,
          timeMinutes: 45,
          composition: null,
          compositionBasis: "none",
          additionalRequest: "",
          conditions: [],
          items: [],
          unresolved: [],
        } satisfies InstructionProposalT,
      },
    }),
  );
  await page.goto("/dev/campus-preview?view=exam");
  await page.getByRole("button", { name: "공지 수정" }).click();
  await page.getByRole("textbox", { name: "교수님 안내 원문" }).fill(notice);
  const settings = page.getByRole("region", { name: "시험 설정값" });
  await expect(settings).toContainText("총 10점");
  await expect(settings).toContainText("다시 분석 필요");
  await page.getByRole("button", { name: "공지 분석하기" }).click();
  await expect(settings).toContainText("45분");
  await expect(settings).toContainText("총 10점");
  await expect(settings).toContainText("3주차 자료를 사용합니다.");
  await expect(settings.getByRole("button", { name: "설정 저장" })).toBeEnabled();
  await expect(page.getByRole("form", { name: "시험 설정 초안" })).toHaveCount(0);
  expect(puts).toBe(0);
});

test("설정 로드 실패 후 화면을 복구하고 좁은 화면에서 긴 내용을 넘치지 않게 표시한다", async ({
  page,
}) => {
  const request = "출제범위".repeat(70);
  const profile = { ...emptyExamProfile(), revision: 1, defaultRequest: request, timeMinutes: 90 };
  let loaded = false;
  await page.route("**/api/courses/preview-course/exam-profile", (route) => {
    return !loaded
      ? route.fulfill({ status: 503, json: { ok: false, error: "시험 설정을 불러오지 못했어요." } })
      : route.fulfill({ json: { ok: true, profile, materials: [] } });
  });
  await page.route("**/api/courses/preview-course/exam-sets", (route) =>
    route.fulfill({ json: { ok: true, exams: [] } }),
  );
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/dev/campus-preview?view=exam");
  await expect(
    page.getByRole("alert").filter({ hasText: "시험 설정을 불러오지 못했어요." }),
  ).toBeVisible();
  await expect(page.getByRole("textbox", { name: "교수님 안내 원문" })).toHaveCount(0);
  loaded = true;
  await page.getByRole("button", { name: "다시 불러오기" }).click();
  const settings = page.getByRole("region", { name: "시험 설정값" });
  await expect(settings).toContainText("90분");
  await settings.getByText("시험 범위·요청 전체 보기", { exact: false }).click();
  await expect(settings.getByText(request, { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "공지 입력" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "교수님 안내 원문" })).toHaveCount(0);
  const layout = await page.locator("[data-dashboard-scroll]").evaluate((main) => ({
    visible: main.clientWidth,
    content: main.scrollWidth,
  }));
  expect(layout.content).toBeLessThanOrEqual(layout.visible);
});

test("공부 범위와 출제 포인트를 첫 화면에서 확인하고 상세 설정은 필요할 때만 연다", async ({
  page,
}) => {
  await page.route("**/api/courses/preview-course/exam-profile", (route) =>
    route.fulfill({
      json: {
        ok: true,
        profile: {
          ...emptyExamProfile(),
          revision: 1,
          professorInstructions: "범위 3~6주차. 사례 적용 위주. 객관식 10문항. 50분.",
          noticeHighlights: {
            scope: "3~6주차 강의 자료",
            focus: "사례에 이론 적용",
            format: "객관식 10문항",
          },
          timeMinutes: 50,
        },
        materials: [],
      },
    }),
  );
  await page.route("**/api/courses/preview-course/exam-sets", (route) =>
    route.fulfill({ json: { ok: true, exams: [] } }),
  );
  await page.goto("/dev/campus-preview?view=exam");
  const overview = page.getByRole("region", { name: "시험 설정값" });
  await expect(overview.getByText("3~6주차 강의 자료")).toBeInViewport();
  await expect(overview.getByText("사례에 이론 적용")).toBeInViewport();
  await expect(overview.getByText("객관식 10문항")).toBeInViewport();
  await expect(overview.getByText("50분")).toBeInViewport();
  await expect(overview.getByText("총점", { exact: true })).toBeVisible();
  await expect(overview.getByText("값 없음", { exact: true })).toHaveCount(1);
  await expect(page.locator("[data-exam-editor] textarea")).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "시험 선택" })).toHaveCount(0);
  await page.getByRole("button", { name: "상세 설정" }).click();
  const panel = page.getByRole("dialog", { name: "상세 설정" });
  await expect(panel.getByRole("combobox", { name: "시험 선택" })).toBeVisible();
  await panel.getByText("조건 직접 입력·수정", { exact: true }).click();
  await expect(panel.getByRole("textbox", { name: /^추가 요청/ })).toBeVisible();
  await panel.getByRole("button", { name: "닫기" }).click();
  await expect(panel).toBeHidden();
  await expect(overview.getByText("사례에 이론 적용")).toBeVisible();
});

test("전체 시험 범위에서 추천한 과목 자료를 선택하면 저장하고 연결 출제로 이어간다", async ({
  page,
}) => {
  const ids = [11, 12, 13, 14].map((n) => `20000000-0000-4000-8000-0000000000${n}`);
  const materials = [
    { id: ids[0], title: "3.1. 페이징", readable: true },
    { id: ids[1], title: "가상 메모리", readable: true, week: 4 },
    { id: ids[2], title: "6주차 파일 시스템", readable: true },
    { id: ids[3], title: "4주차 스캔", readable: false },
  ];
  const courseId = "preview-course";
  let profile = {
    ...emptyExamProfile(),
    revision: 1,
    professorInstructions: "범위는 3~4주차입니다. 객관식 문제를 냅니다.",
    noticeHighlights: {
      scope: "3~4주차",
      focus: "",
      format: "객관식 · 서술형",
      scopeFormats: [
        { scope: "3주차 페이징", format: "객관식" },
        { scope: "4주차", format: "서술형" },
      ],
    },
  };
  await page.route(`**/api/courses/${courseId}/exam-profile`, async (route) => {
    if (route.request().method() === "PUT") {
      const submitted = route.request().postDataJSON();
      expect(submitted.scopeMaterialIds).toEqual(ids.slice(0, 2));
      profile = { ...submitted, revision: 2 };
    }
    await route.fulfill({ json: { ok: true, profile, materials } });
  });
  await page.route(`**/api/courses/${courseId}/exam-sets`, (route) =>
    route.fulfill({ json: { ok: true, exams: [] } }),
  );
  await page.goto("/dev/campus-preview?view=exam");
  const scope = page.getByRole("region", { name: "시험 범위와 연결 자료" });
  await expect(scope.getByText(/2개를 찾았어요/)).toBeVisible();
  await expect(
    scope.getByRole("list", { name: "추천 시험 범위 자료" }).getByRole("listitem"),
  ).toHaveCount(2);
  await expect(scope.getByRole("link", { name: /연습 문제 만들기/ })).toHaveCount(0);
  await scope.getByText("연결 자료 선택", { exact: false }).click();
  await scope.getByRole("button", { name: "추천 자료 2개 선택" }).click();
  await expect(scope.getByRole("checkbox", { name: /6주차/ })).not.toBeChecked();
  await expect(scope.getByRole("checkbox", { name: /4주차 스캔/ })).toBeDisabled();
  await scope.getByRole("button", { name: "설정 저장" }).click();
  await expect(scope.getByRole("link", { name: "연결 자료로 연습 문제 만들기" })).toHaveAttribute(
    "href",
    `/dashboard/quiz?examCourse=${courseId}`,
  );
  await page.reload();
  const chosen = page.getByRole("list", { name: "선택한 시험 범위 자료" });
  await expect(chosen.getByRole("link", { name: "3.1. 페이징" })).toBeVisible();
  await expect(chosen.getByRole("link", { name: "가상 메모리" })).toBeVisible();
  await expect(chosen.getByRole("listitem")).toHaveCount(2);
  await expect(chosen.getByRole("listitem").filter({ hasText: "3.1. 페이징" })).toContainText(
    "객관식",
  );
  await expect(chosen.getByRole("listitem").filter({ hasText: "가상 메모리" })).toContainText(
    "서술형",
  );
});
