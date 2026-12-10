import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test("과제 조건과 요청한 형식을 그대로 사용해 Word와 PPTX를 받는다", async ({ page }, testInfo) => {
  const topic = "도서관 좌석 예약 조사";
  const condition = "비교 기준을 먼저 쓰고 자료를 인용한다.";
  const reportId = "53fbe72a-26fd-45e9-9c76-d14f9368ee99";
  const slidesId = "b4711a33-f442-4a5f-9295-c323412fe65f";
  const requests = new Map<string, Record<string, unknown>>();
  type Snapshot = {
    id: string;
    scope: string;
    title: string;
    version: number;
    snapshot: Record<string, unknown>;
  };
  const saved = new Map<string, Snapshot>();
  const deleted = new Set<string>();
  let deleteAttempts = 0;
  await page.route(/\/api\/tools\/assignment-state/, async (route) => {
    const { searchParams } = new URL(route.request().url());
    const scope = searchParams.get("scope");
    const id = searchParams.get("id");
    const staleIds = searchParams.get("deleted");
    if (staleIds)
      return route.fulfill({ json: staleIds.split(",").filter((id) => deleted.has(id)) });
    if (route.request().method() === "DELETE" && scope === "projects" && id) {
      deleteAttempts++;
      if (deleteAttempts === 1) return route.fulfill({ status: 503 });
      saved.delete(`projects/${id}`);
      deleted.add(id);
      return route.fulfill({ status: 204 });
    }
    if (route.request().method() === "PUT") {
      const item = route.request().postDataJSON() as Snapshot;
      if (item.scope === "projects" && deleted.has(item.id)) return route.fulfill({ status: 410 });
      const key = `${item.scope}/${item.id}`;
      if ((saved.get(key)?.version ?? 0) <= item.version) saved.set(key, item);
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({
      json: id
        ? (saved.get(`${scope}/${id}`) ?? null)
        : [...saved.values()]
            .filter((item) => item.scope === scope)
            .sort((a, b) => b.version - a.version),
    });
  });
  await page.route("**/api/wizards/assignment/submission-review", async (route) => {
    expect(route.request().postData()).toContain("내가 수정한 비교 기준과 관찰 기록");
    return route.fulfill({
      json: {
        modelId: "fixture",
        checkedAt: "2030-11-27T09:00:00Z",
        checks: [
          {
            requirement: condition,
            status: "missing",
            next: "관찰 근거를 보강하세요.",
            quote: "",
            page: null,
            section: 1,
          },
        ],
      },
    });
  });

  await page.route(/\/api\/wizards\/(report-structure|presentation)$/, (route) => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1) ?? "";
    requests.set(name, route.request().postDataJSON());
    return route.fulfill({
      json: { ok: true, jobId: name === "presentation" ? slidesId : reportId },
    });
  });
  await page.route(/\/api\/jobs\/(53fbe72a|b4711a33)/, (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-1);
    const common = { watermark: "", rubricChecks: [], evidenceNotes: [] };
    const output =
      id === slidesId
        ? {
            ...common,
            outline: Array.from({ length: 4 }, (_, index) => ({
              slideNo: index + 1,
              title: `발표 항목 ${index + 1}`,
              structure: ["관찰 자료의 범위를 소개한다."],
              purpose: "조사 내용 설명",
              speakerNote: "관찰과 해석을 구분해 발표하세요.",
              estimatedSec: 75,
            })),
            qaBank: [],
            deliveryTips: [],
          }
        : {
            ...common,
            rejected: false,
            thesis: "두 제도를 같은 기준으로 비교한다.",
            sections: [
              {
                order: 1,
                title: "비교 기준",
                purpose: "두 제도의 비교 기준을 설명한다.",
                estimatedPages: 2,
                keyQuestions: ["같은 기준을 어떻게 적용할까?"],
              },
            ],
            preWriteChecks: [],
            commonPitfalls: [],
          };
    return route.fulfill({ json: { ok: true, job: { id, status: "done", result: { output } } } });
  });

  await page.goto("/dashboard/tools/assignment");
  const pasted = page.getByRole("textbox", { name: "교수님 공지 붙여넣기" });
  await expect(pasted).toBeInViewport();
  const notice = "보고서에서 입장과 근거를 나눠 설명하세요.\n마감 2030년 11월 27일 오후 6시까지";
  await pasted.fill(notice);
  await expect(page.getByRole("combobox", { name: "저장한 과제" })).toBeVisible();
  await page.reload();
  await expect(pasted).toHaveValue(notice);
  await page.getByRole("button", { name: "과제 조건 직접 입력" }).click();
  await page.getByRole("textbox", { name: "과제 주제" }).fill(topic);
  await page.route("**/api/events", (route) => {
    const body = route.request().postDataJSON();
    expect(body).toMatchObject({
      kind: "assignment",
      starts_at: "2030-11-27T09:00:00.000Z",
      reminder_minutes: 60,
    });
    expect(body.request_id).toBe(body.assignment_project_id);
    return route.fulfill({ json: { event: { startsAt: body.starts_at } } });
  });
  await page.getByRole("button", { name: "마감 날짜·알림 수정" }).click();
  await expect(page.getByLabel("마감일")).toHaveValue("2030-11-27");
  await expect(page.getByLabel("시간 (선택)")).toHaveValue("18:00");
  await page.getByRole("combobox", { name: "알림", exact: true }).selectOption("60");
  await page.getByRole("button", { name: "캘린더에 추가" }).click();
  await expect(page.getByRole("link", { name: "등록된 마감 일정 보기" })).toHaveAttribute(
    "href",
    /date=2030-11-27/,
  );
  await page.getByRole("button", { name: /리포트 · Word/ }).click();
  await page.getByRole("button", { name: /발표 · PowerPoint/ }).click();
  await page.getByRole("spinbutton", { name: "목표 쪽수" }).fill("2");
  await page.getByRole("spinbutton", { name: "발표 시간 (분)" }).fill("5");
  await page.getByRole("spinbutton", { name: "슬라이드 수 (선택)" }).fill("4");
  await page.getByRole("textbox", { name: "반영할 평가·제출 조건" }).fill(condition);
  await page.getByRole("button", { name: "요청 작성" }).click();
  await page.getByRole("button", { name: "편집할 초안", exact: false }).first().click();
  await page.getByRole("button", { name: "작성 가이드로 바꾸기" }).click();
  await page.getByRole("button", { name: "작성 가이드 만들기" }).click();

  await expect(page.getByRole("tab", { name: "목차·작성 가이드" })).toBeVisible();
  expect(requests.get("report-structure")).toMatchObject({
    topic,
    targetPages: 2,
    assignmentRubric: condition,
    outputMode: "outline",
  });
  expect(requests.get("presentation")).toMatchObject({
    topic,
    durationMin: 5,
    slideCount: 4,
    assignmentRubric: condition,
    outputMode: "outline",
  });
  // CLAUDE.md §4: the bold AI-draft warning sits at the head and tail of the result, and
  // "내 표현으로 다시 쓰기" opens the editor with the cursor in the first section.
  await expect(
    page.getByRole("note").filter({ hasText: "본인 표현으로 다시 쓰지 않으면" }),
  ).toHaveCount(2);
  await page.getByRole("button", { name: "내 표현으로 다시 쓰기" }).first().click();
  await expect(page.getByRole("tab", { name: "편집·다운로드" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.locator("[role=tabpanel]:not([hidden]) textarea").first()).toBeFocused();
  await page.getByRole("tab", { name: "편집·다운로드" }).click();
  await expect(page.getByRole("textbox", { name: /비교 기준/ })).toHaveValue(
    /같은 기준을 어떻게 적용할까/,
  );
  await page.getByRole("textbox", { name: /비교 기준/ }).fill("내가 수정한 비교 기준과 관찰 기록");
  await page.getByRole("button", { name: "이 초안 점검" }).click();
  await page.getByRole("button", { name: "제출 전 점검", exact: true }).click();
  await expect(page.getByText("관찰 근거를 보강하세요.")).toBeVisible();
  await page.getByRole("button", { name: "비교 기준 수정하기" }).click();
  await expect(page.getByRole("textbox", { name: /비교 기준/ })).toBeFocused();
  const word = page.waitForEvent("download");
  await page.getByRole("button", { name: "Word 작성 가이드 다운로드" }).click();
  const wordFile = await word;
  expect(wordFile.suggestedFilename()).toMatch(/\.docx$/);
  await wordFile.saveAs(testInfo.outputPath("guide.docx"));

  await page.getByRole("button", { name: /발표 · PowerPoint/ }).click();
  await expect(page.getByRole("tab", { name: "슬라이드 흐름" })).toBeVisible();
  await page.getByRole("tab", { name: "편집·다운로드" }).click();
  const deck = page.waitForEvent("download");
  await page.getByRole("button", { name: "PPTX 구성 다운로드" }).click();
  const deckFile = await deck;
  expect(deckFile.suggestedFilename()).toMatch(/\.pptx$/);
  await deckFile.saveAs(testInfo.outputPath("outline.pptx"));
  await expect
    .poll(() => saved.get(`drafts/${reportId}`)?.snapshot.edits)
    .toEqual({ 1: "내가 수정한 비교 기준과 관찰 기록" });
  const projectId = await page.getByRole("combobox", { name: "저장한 과제" }).inputValue();
  await expect.poll(() => saved.get(`projects/${projectId}`)?.snapshot.activeResult).toBe("slides");
  await page.evaluate(() => localStorage.clear());
  await page.goto(`/dashboard/tools/assignment?project=${projectId}`);
  await page.getByRole("button", { name: /리포트 · Word/ }).click();
  await page.getByRole("tab", { name: "편집·다운로드" }).click();
  await expect(page.getByRole("textbox", { name: /비교 기준/ })).toHaveValue(
    "내가 수정한 비교 기준과 관찰 기록",
  );
  await page.getByRole("button", { name: "마지막 수정 위치" }).click();
  await expect(page.getByRole("textbox", { name: /비교 기준/ })).toBeFocused();
  await page.getByRole("button", { name: "새 과제 시작" }).click();
  await expect(pasted).toHaveValue("");
  await page.getByRole("combobox", { name: "저장한 과제" }).selectOption({ label: topic });
  await expect(page.getByRole("tab", { name: "목차·작성 가이드" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width + 1,
  );

  const cachedProject = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((key) => key.endsWith(":projects"));
    return key ? { key, value: localStorage.getItem(key)! } : null;
  });
  expect(cachedProject).not.toBeNull();
  const deleteButton = page.getByRole("button", { name: "과제 삭제", exact: true });
  const confirmation = page.getByRole("dialog", { name: "저장한 과제를 삭제할까요?" });
  await deleteButton.click();
  await expect(confirmation.getByText(/도서관 좌석 예약 조사/)).toBeVisible();
  await expect(confirmation.getByRole("button", { name: "취소", exact: true })).toBeFocused();
  await confirmation.getByRole("button", { name: "취소", exact: true }).click();
  expect(deleteAttempts).toBe(0);

  await deleteButton.click();
  await confirmation.getByRole("button", { name: "과제 삭제", exact: true }).click();
  await expect(confirmation.getByRole("alert")).toContainText("다시 시도");
  expect(saved.has(`projects/${projectId}`)).toBe(true);
  await confirmation.getByRole("button", { name: "과제 삭제", exact: true }).click();
  await expect(confirmation).toBeHidden();
  await expect(pasted).toHaveValue("");
  await expect(page.getByText("저장한 과제를 삭제했어요.")).toBeVisible();
  expect(deleted.has(projectId)).toBe(true);
  expect(saved.has(`projects/${projectId}`)).toBe(false);

  // Another device can still have an older browser copy of this project.
  await page.evaluate((cached) => {
    if (cached) localStorage.setItem(cached.key, cached.value);
  }, cachedProject);
  await page.goto(`/dashboard/tools/assignment?project=${projectId}`);
  await expect(page.getByText("이미 삭제된 과제예요.")).toBeVisible();
  await expect(pasted).toHaveValue("");
  await expect(page.getByRole("option", { name: topic })).toHaveCount(0);
  expect(saved.has(`projects/${projectId}`)).toBe(false);
});
