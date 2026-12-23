import { expect, test } from "@playwright/test";
import type { ToolThread, ToolTurn } from "../src/lib/tool-conversations";

test.use({ serviceWorkers: "block" });

test("왼쪽 목록으로 대화를 전환하고 새 채팅으로 작업 양식을 초기화한다", async ({ page }) => {
  const store = new Map<string, { thread: ToolThread; turns: ToolTurn[] }>();
  const reply = {
    heading: "근거부터 비교하세요",
    sections: [{ label: "작성 방향", text: "사례마다 같은 기준을 적용해 봅니다.", references: [] }],
    question: "",
    plan: null,
  };
  await page.route(/\/api\/tools\/conversations(?:\?|\/)/, (route) => {
    const url = new URL(route.request().url());
    const id = url.pathname.split("/")[4];
    if (!id) {
      expect(url.searchParams.get("tool")).toBe("report-structure");
      return route.fulfill({
        json: { items: [...store.values()].map(({ thread }) => thread), more: false },
      });
    }
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      expect(body.tool).toBe("report-structure");
      const thread: { thread: ToolThread; turns: ToolTurn[] } = store.get(id) ?? {
        thread: { id, title: body.prompt, updatedAt: new Date().toISOString() },
        turns: [],
      };
      thread.turns.push({
        id: body.turnId,
        prompt: body.prompt,
        mode: "chat",
        state: "done",
        reply:
          body.answerFormat === "table"
            ? {
                ...reply,
                requestedFormat: "table",
                format: "table",
                tableHeaders: ["기준", "검토 내용", "다음 단계"],
              }
            : reply,
      });
      store.set(id, thread);
      return route.fulfill({ json: { thread: thread.thread, reply: thread.turns.at(-1)?.reply } });
    }
    const entry = store.get(id);
    return route.fulfill({ json: { ...entry, files: [], job: null, plan: null, before: null } });
  });
  await page.goto("/dev/campus-preview?view=tool-conversations");
  const list = page.getByRole("navigation", { name: "대화 목록" });
  const toggle = list.getByRole("button", { name: "대화 목록", exact: true });
  const panel = page.getByRole("region", { name: "도구 작업 화면" });
  // Phones and tablets put the button in the list row; laptops keep it above the form.
  const ask = page.getByRole("button", { name: "질문하기" }).filter({ visible: true });
  const formTitle = panel.getByRole("heading", { name: "리포트 작업 양식" });
  const topic = panel.getByRole("textbox", { name: "리포트 주제" });
  const composer = panel.getByPlaceholder(/두 글을 비교하는 과제/);
  const format = panel.getByRole("combobox", { name: "답변 형식" });
  const send = panel.getByRole("button", { name: "전송", exact: true });
  const first = "두 글을 비교할 기준을 정해 주세요.";
  const second = "표지에 어떤 항목이 필요한가요?";
  const row = (name: string) => list.getByRole("button", { name, exact: true });
  const showList = async () => {
    if ((await toggle.isVisible()) && (await toggle.getAttribute("aria-expanded")) === "false") {
      await toggle.click();
    }
  };

  await expect(formTitle).toBeVisible();
  if (!(await toggle.isVisible())) {
    const navBox = await list.boundingBox();
    const panelBox = await panel.boundingBox();
    expect(navBox && panelBox && navBox.x + navBox.width < panelBox.x).toBe(true);
  }
  await topic.fill("초기화할 작업 주제");
  await ask.click();
  await composer.fill(first);
  await format.selectOption("table");
  await send.click();
  await expect(panel.getByRole("heading", { name: reply.heading })).toBeVisible();
  await expect(
    panel.getByRole("table").getByRole("columnheader", { name: "다음 단계" }),
  ).toBeVisible();
  await showList();
  await expect(row(first)).toHaveAttribute("aria-current", "true");

  await page.reload();
  await expect(panel.getByRole("heading", { name: reply.heading })).toBeVisible();
  await expect(format).toHaveValue("table");
  await composer.fill("같은 기준을 사례표에 쓰면 될까요?");
  await send.click();
  await expect(panel.getByRole("heading", { name: reply.heading })).toHaveCount(2);
  expect([...store.values()][0].turns).toHaveLength(2);

  await list.getByRole("button", { name: "새 채팅" }).click();
  await expect(formTitle).toBeVisible();
  await expect(topic).toHaveValue("");
  await expect(page).not.toHaveURL(/conversation=/);
  await ask.click();
  await expect(composer).toHaveValue("");
  await expect(format).toHaveValue("auto");
  await composer.fill(second);
  await send.click();
  await expect(panel.getByText(second, { exact: true })).toBeVisible();
  await showList();
  await row(first).click();
  await expect(panel.getByText(first, { exact: true })).toBeVisible();
  await expect(panel.getByText(second, { exact: true })).toHaveCount(0);
  await expect(formTitle).toBeHidden();
  await page.goBack();
  await expect(panel.getByText(second, { exact: true })).toBeVisible();
  await expect(panel.getByText(first, { exact: true })).toHaveCount(0);
  await list.getByRole("button", { name: "새 채팅" }).click();
  await expect(formTitle).toBeVisible();
  await showList();
  await expect(row(first)).toBeVisible();
  await expect(row(second)).toBeVisible();
});

test("도구 목록에서 작업을 골라 필터와 관계없이 정확한 화면을 연다", async ({ page }) => {
  test.skip(
    Boolean(process.env.E2E_BASE_URL) && !process.env.E2E_STORAGE_STATE,
    "외부 환경은 로그인 세션 필요",
  );
  await page.goto("/dashboard/tools");
  await expect(page.getByRole("heading", { level: 1, name: "도구", exact: true })).toBeVisible();

  const hero = page.getByRole("region", { name: "과제 안내를 넣으면 제출 조건을 표로 정리해요" });
  const assignmentTools = page.getByRole("list", { name: "과제 쓰기" });
  const hrefs = [];
  for (const area of [
    hero,
    assignmentTools,
    page.getByRole("list", { name: "발표 준비" }),
    page.getByRole("list", { name: "시험 공부" }),
    page.getByRole("list", { name: "내가 만든 도구" }),
  ]) {
    await expect(area).toBeVisible();
    hrefs.push(
      ...(await area
        .getByRole("link")
        .evaluateAll((links) => links.map((link) => link.getAttribute("href")))),
    );
  }
  expect(hrefs.length).toBe(12);
  expect(new Set(hrefs).size).toBe(hrefs.length);

  const filter = page.getByRole("navigation", { name: "도구 분류" });
  await filter.getByRole("link", { name: "시험" }).click();
  await expect(filter.getByRole("link", { name: "시험" })).toHaveAttribute("aria-current", "page");
  const examTools = page.getByRole("list", { name: "시험 도구" });
  await expect(examTools.getByRole("link", { name: "벼락치기 학습 계획" })).toHaveAttribute(
    "href",
    "/dashboard/tools/exam-cram",
  );
  await expect(examTools.getByRole("link", { name: "과목별 시험 준비" })).toHaveAttribute(
    "href",
    "/dashboard/study/plans",
  );
  await page.reload();
  await expect(examTools).toBeVisible();
  const search = page.getByRole("searchbox", { name: "도구 검색" });
  await search.fill("질의응답");
  await page
    .getByRole("search", { name: "도구 찾기" })
    .getByRole("button", { name: "검색", exact: true })
    .click();
  await expect(page.getByText("이 분류에 검색어와 일치하는 도구가 없어요.")).toBeVisible();
  await filter.getByRole("link", { name: "전체", exact: true }).click();
  const results = page.getByRole("list", { name: "도구 검색 결과" });
  await expect(results.getByRole("link", { name: "발표자료 구조화" })).toHaveAttribute(
    "href",
    "/dashboard/tools/presentation",
  );
  await page.getByRole("link", { name: "검색 지우기" }).click();
  await expect(assignmentTools).toBeVisible();
  await filter.getByRole("link", { name: "과제" }).click();
  await expect(examTools).toBeHidden();
  await page.getByRole("link", { name: "과제 채팅", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/tools\/assignment-chat$/);
  await expect(page.getByRole("heading", { level: 1, name: "과제 채팅" })).toBeVisible();
});

test("다시 연 대화의 저장된 작업과 이전 마무리 정리는 경고와 다시 쓰기 편집 칸을 유지한다", async ({
  page,
}) => {
  const id = "0f3c2b9a-1d2e-4f5a-8b6c-7d8e9f0a1b2c";
  const thread: ToolThread = {
    id,
    title: "도서관 좌석 리포트",
    updatedAt: new Date().toISOString(),
  };
  const turns: ToolTurn[] = [
    {
      id: "turn-finish",
      prompt: "정리해 줘",
      mode: "finish",
      state: "done",
      reply: {
        heading: "제출 전 정리",
        sections: [{ label: "결론", text: "두 제도는 대기 시간에서 차이가 난다.", references: [] }],
        question: "",
        plan: null,
      },
    },
    {
      id: "turn-chat",
      prompt: "근거를 더 보강하려면?",
      mode: "chat",
      state: "done",
      reply: {
        heading: "근거 보강 방향",
        sections: [{ label: "방향", text: "사례를 하나 더 찾아봐요.", references: [] }],
        question: "",
        plan: null,
      },
    },
  ];
  const section = (order: number, title: string) => ({
    order,
    title,
    purpose: `${title}에서 독자가 얻을 내용을 정리한다.`,
    keyQuestions: ["두 제도를 어떤 기준으로 비교할까?", "대기 시간 자료는 어디서 얻을까?"],
    estimatedPages: 1,
  });
  const output = {
    headline: "도서관 좌석 예약제 4쪽 분석 리포트",
    thesis: "두 좌석 제도를 같은 기준으로 비교해 장단점을 정리한다.",
    sections: [section(1, "비교 기준"), section(2, "대기 시간"), section(3, "공정성")],
    preWriteChecks: [
      "비교 기준을 먼저 정했는지 확인한다.",
      "자료 출처를 기록했는지 확인한다.",
      "결론이 기준과 맞는지 확인한다.",
    ],
    commonPitfalls: ["한 제도만 길게 설명하기 쉽다.", "출처 없는 수치를 쓰기 쉽다."],
    watermark: "이 자료는 학습 보조용이며 본인이 다시 써야 해요.",
  };
  await page.route(/\/api\/tools\/conversations(?:\?|\/)/, (route) => {
    const routeId = new URL(route.request().url()).pathname.split("/")[4];
    if (!routeId) return route.fulfill({ json: { items: [thread], more: false } });
    return route.fulfill({
      json: {
        thread,
        turns,
        files: [],
        plan: null,
        before: null,
        // A wizard job finished without a history record (generationId null).
        job: {
          id: "job-1",
          tool: "report-structure",
          generationId: null,
          status: "done",
          request: "",
          result: "도서관 좌석 예약제 4쪽 분석 리포트",
          evidence: [],
          payload: {
            topic: "도서관 좌석 예약제",
            reportType: "분석",
            targetPages: 4,
            audience: "교수님",
            output,
          },
        },
      },
    });
  });
  await page.goto(`/dev/campus-preview?view=tool-conversations&conversation=${id}`);
  const warning = (scope: ReturnType<typeof page.locator>) =>
    scope.getByRole("note").filter({ hasText: "본인 표현으로 다시 쓰지 않으면" });

  // The earlier finish reply keeps both warnings and its own rewrite editor; the plain
  // coaching answer after it does not get them.
  const summary = page.getByRole("listitem").filter({ hasText: "제출 전 정리" });
  const coaching = page.getByRole("listitem").filter({ hasText: "근거 보강 방향" });
  await expect(warning(summary)).toHaveCount(2);
  await expect(warning(coaching)).toHaveCount(0);
  await summary.getByRole("button", { name: "내 표현으로 다시 쓰기" }).click();
  const ownWords = summary.getByRole("textbox", { name: /내 표현으로 다시 쓰기/ });
  await expect(ownWords).toBeFocused();
  await expect(ownWords).toHaveValue(/두 제도는 대기 시간에서 차이가 난다/);

  // The saved job redraws the wizard card, whose rewrite action opens the editor tab.
  const saved = page.getByRole("region", { name: "저장된 도구 작업" });
  await expect(warning(saved)).toHaveCount(2);
  await saved.getByRole("button", { name: "내 표현으로 다시 쓰기" }).first().click();
  await expect(saved.getByRole("tab", { name: "편집·다운로드" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(saved.locator("[role=tabpanel]:not([hidden]) textarea").first()).toBeFocused();
});
