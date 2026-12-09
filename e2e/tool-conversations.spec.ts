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
  const shortcuts = page.getByRole("list", { name: "추천 작업" });
  const rest = page.getByRole("list", { name: "그 밖의 도구" });
  const hrefs = await hero
    .getByRole("link")
    .or(shortcuts.getByRole("link"))
    .or(rest.getByRole("link"))
    .evaluateAll((links) => links.map((link) => link.getAttribute("href")));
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
  await expect(shortcuts).toBeVisible();
  await filter.getByRole("link", { name: "과제" }).click();
  await expect(examTools).toBeHidden();
  await page.getByRole("link", { name: "과제 채팅", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/tools\/assignment-chat$/);
  await expect(page.getByRole("heading", { level: 1, name: "과제 채팅" })).toBeVisible();
});
