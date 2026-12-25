import { expect, type Page, test } from "@playwright/test";
import type { EventView } from "../src/lib/data/events";
import { addDaysToDateKey, kstDateKey, kstDateKeyToIso } from "../src/lib/kst";

test.use({ serviceWorkers: "block" });

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1280) < 640;

/** Phones keep layer chips and import links in the filter sheet instead of the top bar. */
async function openFilterSheet(page: Page) {
  if (isPhone(page)) await page.getByRole("button", { name: /표시할 일정 고르기/ }).click();
}

/** Phones open sentence entry from the round add button; the manual form is one tap inside. */
async function openManualForm(page: Page) {
  await page.getByRole("button", { name: "일정 추가", exact: true }).click();
  if (isPhone(page)) await page.getByRole("button", { name: "직접 적기" }).click();
}

test("터치로 일정 목록을 열고 연동 메뉴에서 구독 주소를 발급 및 해제한다", async ({ page }) => {
  const firstVersion = "2026-11-16T00:00:00.000Z";
  const secondVersion = "2026-11-16T00:01:00.000Z";
  const feedPath = `/api/calendar/feed/${"a".repeat(43)}.ics`;
  let issuedAt: string | null = firstVersion;
  await page.route("**/api/calendar/subscription", async (route) => {
    const request = route.request();
    if (request.method() === "POST") {
      expect(request.headers()["if-match"]).toBe(firstVersion);
      issuedAt = secondVersion;
      return route.fulfill({ status: 201, json: { issuedAt, path: feedPath } });
    }
    if (request.method() === "DELETE") issuedAt = null;
    return route.fulfill({ json: { issuedAt } });
  });
  await page.route(/\/api\/events\?/, (route) => {
    const query = new URL(route.request().url()).searchParams;
    const from = Date.parse(query.get("from") ?? "");
    const to = Date.parse(query.get("to") ?? "");
    const events: Partial<EventView>[] = [];
    if (to - from === 30 * 86400000) {
      const startsAt = new Date(from + 6 * 3600000).toISOString();
      events.push({
        id: "agenda-event",
        title: "건축 설계 과제",
        startsAt,
        endsAt: null,
        allDay: false,
        kind: "assignment",
        confirmed: true,
      });
    }
    return route.fulfill({ json: { ok: true, events } });
  });

  await page.goto("/dev/campus-preview?view=calendar&scale=month");
  await page.getByRole("tab", { name: "목록" }).click();
  await expect(page).toHaveURL(/scale=agenda/);
  const event = page.getByRole("button", { name: "06:00 건축 설계 과제" });
  await expect(event).toBeVisible();
  expect((await event.boundingBox())?.height).toBeGreaterThanOrEqual(44);

  await openFilterSheet(page);
  const integration = page.getByRole("button", { name: "가져오기·연동" });
  expect((await integration.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await integration.click();
  const menu = page.getByRole("dialog", { name: "가져오기·연동" });
  await expect(menu.getByRole("link", { name: "시간표 가져오기" })).toBeVisible();
  await expect(menu.getByRole("link", { name: "일정 파일 내려받기 (.ics)" })).toBeVisible();
  await menu.getByRole("button", { name: "Google·Apple 캘린더에 연결" }).click();
  const feed = page.getByRole("dialog", { name: "외부 캘린더 구독" });
  await feed.getByRole("button", { name: "새 주소 발급" }).click();
  await expect(feed.getByRole("textbox", { name: "구독 주소" })).toHaveValue(
    new URL(feedPath, page.url()).href,
  );
  await feed.getByRole("button", { name: "구독 해제" }).click();
  await expect(feed.getByRole("button", { name: "구독 주소 만들기" })).toBeVisible();
  await expect(feed.getByRole("textbox", { name: "구독 주소" })).toHaveCount(0);
});

test("일정 종류를 한 개씩 켜고 여러 개를 겹쳐서 볼 수 있다", async ({ page }) => {
  await page.route(/\/api\/events\?/, async (route) => {
    const query = new URL(route.request().url()).searchParams;
    const from = Date.parse(query.get("from") ?? "");
    const startsAt = new Date(from + 6 * 3600000).toISOString();
    const events: Partial<EventView>[] = [
      { id: "personal", title: "개인 프로젝트 제출", kind: "assignment", courseColor: "#336699" },
      { id: "timetable", title: "알고리즘 수업", kind: "class", courseColor: "#cc8844" },
      {
        id: "academic",
        title: "학교 수강신청",
        kind: "etc",
        allDay: true,
        academicSource: { school: "예시대학교", url: "https://example.ac.kr/calendar" },
      },
    ].map((event) => ({
      ...event,
      startsAt,
      endsAt: event.id === "academic" ? new Date(from + 3 * 86400000).toISOString() : null,
      confirmed: true,
    })) as Partial<EventView>[];
    await route.fulfill({ json: { ok: true, events } });
  });
  await page.goto("/dev/campus-preview?view=calendar&scale=agenda");
  await openFilterSheet(page);
  const layers = page.getByRole("group", { name: "표시할 일정" });
  const all = layers.getByRole("button", { name: "모두", exact: true });
  const personal = layers.getByRole("button", { name: "내 일정", exact: true });
  const timetable = layers.getByRole("button", { name: "시간표", exact: true });
  const academic = layers.getByRole("button", { name: "학사 일정", exact: true });
  const list = page.getByRole("region", { name: "일정 목록" });
  const personalEvent = list.getByRole("button", { name: /개인 프로젝트/ });
  const classEvent = list.getByRole("button", { name: /알고리즘 수업/ });
  const schoolEvent = list.getByRole("button", { name: /학교 수강신청/ });
  await expect(all).toHaveAttribute("aria-pressed", "true");
  await expect(schoolEvent).toHaveCount(1);
  await expect(schoolEvent).toBeVisible();
  // Rows are plain hairline-separated lines; each row's kind shows as a slim colour bar.
  const colourBar = (row: typeof schoolEvent) => row.locator("span[aria-hidden]").first();
  for (const row of [schoolEvent, personalEvent, classEvent]) {
    await expect(row.locator("..")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(colourBar(row)).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    expect((await row.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  }
  const schoolColour = await colourBar(schoolEvent).evaluate(
    (el) => getComputedStyle(el).backgroundColor,
  );
  await expect(colourBar(personalEvent)).not.toHaveCSS("background-color", schoolColour);
  await expect(colourBar(classEvent)).not.toHaveCSS("background-color", schoolColour);
  await personal.click();
  await expect(personal).toHaveAttribute("aria-pressed", "true");
  await expect(personal).toHaveCSS("border-top-left-radius", /e\+07px|9999px/);
  await expect(personal.locator("span")).toHaveCount(0);
  await expect(personalEvent).toBeVisible();
  await expect(classEvent).toHaveCount(0);
  await expect(schoolEvent).toHaveCount(0);
  await timetable.click();
  await expect(classEvent).toBeVisible();
  await expect(schoolEvent).toHaveCount(0);
  await academic.click();
  await expect(schoolEvent).toBeVisible();
  await personal.click();
  await timetable.click();
  await expect(classEvent).toHaveCount(0);
  await expect(personalEvent).toHaveCount(0);
  await page.reload();
  await openFilterSheet(page);
  await expect(academic).toHaveAttribute("aria-pressed", "true");
  await expect(schoolEvent).toBeVisible();
  await schoolEvent.click();
  await expect(page.getByRole("link", { name: /학교 공식 일정 보기/ })).toHaveAttribute(
    "href",
    "https://example.ac.kr/calendar",
  );
  await expect(page.getByRole("button", { name: "삭제", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "수정", exact: true })).toHaveCount(0);
});

test("달력에서 과목색을 공유하고 학사 일정은 구분된 배경으로 표시한다", async ({ page }) => {
  await page.route(/\/api\/events\?/, async (route) => {
    const query = new URL(route.request().url()).searchParams;
    const from = Date.parse(query.get("from") ?? "");
    function start(hours: number) {
      return new Date(from + hours * 3600000).toISOString();
    }
    const course = { courseId: "course", courseName: "알고리즘", courseColor: "#336699" };
    const events = [
      {
        ...course,
        id: "class",
        kind: "class",
        title: "알고리즘 수업",
        color: "#ff0000",
        startsAt: start(10),
        endsAt: start(11),
        allDay: false,
      },
      {
        ...course,
        id: "assignment",
        kind: "assignment",
        title: "알고리즘 과제",
        color: null,
        startsAt: start(12),
        endsAt: start(13),
        allDay: false,
      },
      {
        id: "academic",
        kind: "etc",
        title: "학교 수강신청",
        startsAt: start(0),
        endsAt: null,
        allDay: true,
        academicSource: { school: "예시대학교", url: "https://example.ac.kr/calendar" },
      },
    ].map((event) => ({ ...event, confirmed: true }));
    await route.fulfill({ json: { ok: true, events } });
  });
  await page.goto("/dev/campus-preview?view=calendar&scale=week");
  for (const view of ["주", "일", "월"]) {
    await page.getByRole("tab", { name: view, exact: true }).click();
    const timetable = page.locator('[title="[수업] 알고리즘"]').first();
    const assignment = page.locator('[title*="알고리즘 과제"]').first();
    await expect(timetable).toBeVisible();
    await expect(assignment).toBeVisible();
    // Read both colors together and retry: right after a view switch the first
    // match can be the outgoing view's node, whose computed style is empty.
    const background = (element: Element) => getComputedStyle(element).backgroundColor;
    let color = "";
    await expect
      .poll(async () => {
        const [course, task] = await Promise.all([
          timetable.evaluate(background),
          assignment.evaluate(background),
        ]);
        color = course;
        return course !== "" && course !== "rgba(0, 0, 0, 0)" && course === task;
      })
      .toBe(true);
    const academicColor = await page
      .locator('[title*="학교 수강신청"]')
      .first()
      .evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(academicColor).not.toBe("rgba(0, 0, 0, 0)");
    expect(academicColor).not.toBe(color);
  }
});

test("기간 일정이 주 경계를 건너고 자정을 넘는 일정이 다음 날에도 표시된다", async ({
  page,
}, testInfo) => {
  await page.route(/\/api\/events\?/, (route) => {
    const params = new URL(route.request().url()).searchParams;
    const from = Date.parse(params.get("from") ?? "");
    const to = Date.parse(params.get("to") ?? "");
    const fixtures = [
      {
        id: "academic-long",
        title: "기말고사 기간",
        startsAt: "2026-11-26T00:00:00+09:00",
        endsAt: "2026-12-02T23:59:00+09:00",
        allDay: true,
        kind: "etc",
        academicSource: { school: "예시대학교", url: "https://example.ac.kr/calendar" },
      },
      {
        id: "project-long",
        title: "종합설계 제출 기간",
        startsAt: "2026-11-27T09:00:00+09:00",
        endsAt: "2026-11-30T15:00:00+09:00",
        allDay: false,
        kind: "assignment",
        location: "설계실",
      },
      {
        id: "another-long",
        title: "팀 프로젝트 기간",
        startsAt: "2026-11-28T00:00:00+09:00",
        endsAt: "2026-12-02T23:59:00+09:00",
        allDay: true,
        kind: "assignment",
      },
      {
        id: "overnight",
        title: "심야 팀 작업",
        startsAt: "2026-11-28T22:00:00+09:00",
        endsAt: "2026-11-29T02:00:00+09:00",
        allDay: false,
        kind: "etc",
      },
    ].map((event) => ({ ...event, confirmed: true }));
    const events = fixtures.filter(
      (event) => Date.parse(event.startsAt) < to && Date.parse(event.endsAt) > from,
    );
    return route.fulfill({ json: { ok: true, events } });
  });
  await page.goto("/dev/campus-preview?view=calendar&scale=month");
  await page.getByRole("button", { name: "날짜로 이동" }).click();
  await page.getByLabel("이동할 날짜").fill("2026-11-27");
  const monthGrid = page.getByRole("region", { name: "월간 달력" });
  await expect(monthGrid.locator("[data-day-bg]")).toHaveCount(35);
  const personalPeriod = page.getByRole("button", { name: /^종합설계 제출 기간,/ });
  await expect(personalPeriod).toHaveCount(2);
  for (const row of await personalPeriod.all()) {
    await expect(row).toHaveText("종합설계 제출 기간");
    await expect(row.locator('[aria-hidden="true"]')).toHaveCount(0);
  }
  const period = page.getByRole("button", { name: /^기말고사 기간, 11\.26–12\.2 종일$/ });
  await expect(period).toHaveCount(2);
  await expect(period.first()).toHaveCSS("grid-column-start", "5");
  await expect(period.first()).toHaveCSS("grid-column-end", "8");
  await expect(period.nth(1)).toHaveCSS("grid-column-start", "1");
  await expect(period.nth(1)).toHaveCSS("grid-column-end", "5");
  await expect(period.first()).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    page.viewportSize()?.width,
  );
  const overflow = page.getByRole("button", { name: /11월 28일 일정 .*개 더 보기/ });
  if (testInfo.project.use.hasTouch) await overflow.tap();
  else await overflow.click();
  await expect(page.getByRole("button", { name: /팀 프로젝트 기간/ }).last()).toBeVisible();
  await page.getByRole("tab", { name: "주", exact: true }).click();
  await expect(period).toHaveCount(1);
  await expect(personalPeriod).toHaveAttribute("aria-description", "다음 주로 이어지는 일정");
  await expect(personalPeriod.locator('span[aria-hidden="true"]')).toHaveCSS(
    "clip-path",
    /^polygon/,
  );
  await page.getByRole("button", { name: "다음 주", exact: true }).click();
  await expect(period).toHaveCount(1);
  await expect(personalPeriod).toHaveAttribute("aria-description", "앞 주에서 이어지는 일정");
  await expect(personalPeriod.locator('span[aria-hidden="true"]')).toHaveCSS(
    "clip-path",
    /^polygon/,
  );
  await page.getByRole("button", { name: "11월 29일 일요일 보기" }).click();
  await expect(page.getByRole("heading", { name: "2026년 11월 29일" })).toBeVisible();
  await expect(page.locator('[title="[기타] 심야 팀 작업"]')).toBeVisible();
  await expect(page.locator('[title="[기타] 심야 팀 작업"]')).toHaveCSS("top", "0px");

  await page.getByRole("button", { name: "날짜로 이동" }).click();
  await page.getByLabel("이동할 날짜").fill("2026-12-01");
  await expect(page.getByRole("heading", { name: "2026년 12월 1일" })).toBeVisible();
  await page.getByRole("tab", { name: "목록", exact: true }).click();
  await page.getByRole("button", { name: "날짜로 이동" }).click();
  await page.getByLabel("이동할 날짜").fill("2026-11-29");
  await page.getByRole("searchbox", { name: "목록 일정 검색" }).fill("설계실");
  await page.getByRole("combobox", { name: "목록 일정 유형" }).selectOption("assignment");
  await expect(page.getByRole("button", { name: /종합설계 제출 기간/ })).toHaveCount(1);
  await expect(page.getByRole("button", { name: /기말고사 기간/ })).toHaveCount(0);
});

test("새 반복 일정의 겹침을 미리 확인하고 과거 일정을 검색해 이동한다", async ({ page }) => {
  await page.route(/\/api\/events\?/, (route) => {
    const search = new URL(route.request().url()).searchParams;
    const when = Date.parse(search.get("from") ?? "");
    const bound = Date.parse(search.get("to") ?? "");
    const lecture = {
      id: "collision-class",
      title: "운영체제 강의",
      kind: "class",
      confirmed: true,
      allDay: false,
      startsAt: "2026-11-24T13:00:00+09:00",
      endsAt: "2026-11-24T15:00:00+09:00",
    };
    const included = Date.parse(lecture.startsAt) < bound && Date.parse(lecture.endsAt) > when;
    return route.fulfill({ json: { ok: true, events: included ? [lecture] : [] } });
  });
  await page.route("**/api/events", (route) => {
    const body = route.request().postDataJSON();
    expect(body.repeat).toEqual({ frequency: "weekly", until: "2026-12-08" });
    expect(body.request_id).toMatch(/^[0-9a-f-]+$/);
    return route.fulfill({ json: { ok: true, count: 3, event: { startsAt: body.starts_at } } });
  });
  await page.route("**/api/events/search", async (route) => {
    expect(route.request().postDataJSON()).toEqual({ query: "설계 발표" });
    await route.fulfill({
      json: {
        ok: true,
        more: false,
        events: [
          {
            id: "older-presentation",
            repeatGroupId: "older-presentation-repeat",
            repeatIndex: 1,
            title: "설계 발표",
            kind: "presentation",
            startsAt: "2026-09-09T03:00:00.000Z",
            endsAt: null,
            allDay: false,
            confirmed: true,
          },
        ],
      },
    });
  });

  await page.goto("/dev/campus-preview?view=calendar&scale=month");
  await openManualForm(page);
  const form = page.getByRole("dialog", { name: "새 일정" });
  await form.getByPlaceholder("새 일정").fill("팀플 정기 회의");
  await form.getByRole("button", { name: "기타", exact: true }).click();
  await form.getByLabel("시작 시간").fill("2026-11-24T14:00");
  await form.getByLabel("종료 시간").fill("2026-11-24T15:00");
  await form.getByLabel("반복", { exact: true }).selectOption("weekly");
  await form.getByLabel("반복 종료일").fill("2026-12-08");
  await expect(form.getByText("겹치는 일정 1개")).toBeVisible();
  await expect(form.getByText("운영체제 강의")).toBeVisible();
  await form.getByRole("button", { name: "추가", exact: true }).click();
  await expect(page.getByText("11월 24일 · 일정 3개를 캘린더에 추가했어요.")).toBeVisible();

  await page.getByRole("button", { name: "저장한 일정 검색", exact: true }).click();
  const search = page.getByRole("dialog", { name: "저장한 일정 검색" });
  await search.getByRole("searchbox").fill("설계 발표");
  await search.getByRole("button", { name: /설계 발표.*2026-09-09/ }).click();
  await expect(page.getByRole("heading", { name: "2026년 9월 9일" })).toBeVisible();
  await page.getByRole("button", { name: "삭제", exact: true }).click();
  const confirm = page.getByRole("dialog", { name: "반복 일정 삭제" });
  await confirm.getByRole("combobox", { name: "반복 일정 삭제" }).selectOption("following");
  await expect(
    confirm.getByRole("button", { name: "이 일정부터 삭제", exact: true }),
  ).toBeVisible();
});

test("시험과 마감으로 바로 들어가 과목별 일정과 자료를 찾는다", async ({ page }) => {
  const today = kstDateKey(new Date());
  const first = addDaysToDateKey(today, 2);
  const due = addDaysToDateKey(today, 6);
  const osId = "10000000-0000-4000-8000-000000000001";
  const designId = "10000000-0000-4000-8000-000000000002";
  const sourceId = "10000000-0000-4000-8000-000000000003";
  const fixtures: Partial<EventView>[] = [
    {
      id: "weekly-class",
      title: "오전 수업",
      kind: "class",
      startsAt: kstDateKeyToIso(first, "09:00"),
    },
    {
      id: "term-exam",
      title: "중간고사",
      kind: "exam",
      courseId: osId,
      courseName: "운영체제",
      startsAt: kstDateKeyToIso(first, "10:00"),
    },
    {
      id: "deadline",
      title: "설계 보고서 제출",
      kind: "assignment",
      courseId: designId,
      courseName: "설계",
      sourceMaterialId: sourceId,
      startsAt: kstDateKeyToIso(first, "08:00"),
      endsAt: kstDateKeyToIso(due, "17:00"),
    },
  ].map((event) => ({ ...event, allDay: false, confirmed: true })) as Partial<EventView>[];
  await page.route(/\/api\/events\?/, (route) =>
    route.fulfill({ json: { ok: true, events: fixtures } }),
  );
  await page.goto("/dev/campus-preview?view=calendar&scale=month");
  await page.getByRole("button", { name: /시험·마감 모아보기/ }).click();
  await expect(page.getByRole("combobox", { name: "목록 일정 유형" })).toHaveValue("study");
  await expect(page.getByRole("link", { name: "시험 준비", exact: true })).toHaveAttribute(
    "href",
    `/dashboard/study/${osId}/exam`,
  );
  await expect(page.getByRole("link", { name: "과제 안내", exact: true })).toHaveAttribute(
    "href",
    `/dashboard/study/${designId}/${sourceId}`,
  );
  await expect(page.getByRole("button", { name: /17:00 설계 보고서 제출/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /오전 수업/ })).toHaveCount(0);
  await page.getByRole("combobox", { name: "학업 일정 과목" }).selectOption(designId);
  await expect(page.getByRole("link", { name: "시험 준비", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "과제 안내", exact: true })).toBeVisible();
});

test("색상 프리셋과 직접 지정 색상을 일정에 저장한다", async ({ page }) => {
  await page.route(/\/api\/events\?/, (route) => route.fulfill({ json: { ok: true, events: [] } }));
  await page.route("**/api/events", (route) => {
    const body = route.request().postDataJSON();
    expect(body.color).toBe("#2b6d8f");
    return route.fulfill({ json: { ok: true, count: 1, event: { startsAt: body.starts_at } } });
  });
  await page.goto("/dev/campus-preview?view=calendar&scale=month");
  await openManualForm(page);
  const form = page.getByRole("dialog", { name: "새 일정" });
  await form.getByPlaceholder("새 일정").fill("색 표시 테스트");
  await form.getByRole("button", { name: "기타", exact: true }).click();
  const palette = form.getByRole("button", { name: "일정 색상 선택", exact: true });
  await palette.click();
  await form.getByRole("button", { name: "장미 #e0445e", exact: true }).click();
  await expect(palette).toHaveAttribute("aria-description", "장미");
  await palette.click();
  await form.getByRole("textbox", { name: "HEX 색상 코드" }).fill("#2B6D8F");
  await expect(palette).toHaveAttribute("aria-description", "#2B6D8F");
  await form.getByRole("button", { name: "추가", exact: true }).click();
  await expect(page.getByText("일정 1개를 캘린더에 추가했어요.", { exact: false })).toBeVisible();
});

test("매월과 매년 반복을 선택하면 해당 주기에 맞는 종료일이 나온다", async ({ page }) => {
  await page.route(/\/api\/events\?/, (route) => route.fulfill({ json: { ok: true, events: [] } }));
  await page.route("**/api/events", (route) => {
    const body = route.request().postDataJSON();
    expect(body.repeat).toEqual({ frequency: "yearly", until: "2027-11-24" });
    return route.fulfill({ json: { ok: true, count: 2, event: { startsAt: body.starts_at } } });
  });
  await page.goto("/dev/campus-preview?view=calendar&scale=month");
  await openManualForm(page);
  const form = page.getByRole("dialog", { name: "새 일정" });
  await form.getByPlaceholder("새 일정").fill("동아리 정기 행사");
  await form.getByRole("button", { name: "기타", exact: true }).click();
  await form.getByLabel("시작 시간").fill("2026-11-24T14:00");
  const repeat = form.getByLabel("반복", { exact: true });
  const until = form.getByLabel("반복 종료일");
  await expect(until).toHaveCount(0);
  await repeat.selectOption({ label: "매월" });
  await expect(until).toHaveValue("2027-02-24");
  await repeat.selectOption({ label: "매년" });
  await expect(until).toHaveValue("2027-11-24");
  await form.getByRole("button", { name: "추가", exact: true }).click();
  await expect(page.getByText(/일정 2개를 캘린더에 추가했어요/)).toBeVisible();
});

test("일정 수정에서 과목 색을 바꾸면 같은 과목 수업의 배경이 함께 바뀐다", async ({ page }) => {
  const day = kstDateKey(new Date());
  const courseId = "10000000-0000-4000-8000-000000000011";
  let color = "#336699";
  await page.route(/\/api\/events\?/, (route) =>
    route.fulfill({
      json: {
        ok: true,
        events: [0, 1].map((i) => ({
          id: `lecture-${i}`,
          courseId,
          courseName: "운영체제",
          courseColor: color,
          title: `운영체제 수업 ${i + 1}`,
          kind: "class",
          confirmed: true,
          allDay: false,
          startsAt: kstDateKeyToIso(day, i === 0 ? "09:00" : "14:00"),
          endsAt: kstDateKeyToIso(day, i === 0 ? "10:00" : "15:00"),
        })),
      },
    }),
  );
  await page.route(`**/api/courses/${courseId}`, (route) => {
    expect(route.request().postDataJSON()).toEqual({ color: "#E0445E" });
    color = "#E0445E";
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto("/dev/campus-preview?view=calendar&scale=day");
  const first = page.getByRole("button", { name: /운영체제 09:00/ });
  const second = page.getByRole("button", { name: /운영체제 14:00/ });
  const original = await second.evaluate((node) => getComputedStyle(node).backgroundColor);
  await first.click();
  await page.getByRole("button", { name: "수정", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "반복 일정 수정" })).toHaveValue("this");
  await page.getByRole("button", { name: "일정 색상 선택", exact: true }).click();
  await page.getByRole("button", { name: "장미 #e0445e" }).click();
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await expect(second).not.toHaveCSS("background-color", original);
  await expect
    .poll(async () => {
      const [firstColor, secondColor] = await Promise.all(
        [first, second].map((event) =>
          event.evaluate((node) => getComputedStyle(node).backgroundColor),
        ),
      );
      return firstColor === secondColor && secondColor !== original;
    })
    .toBe(true);
});

test("캘린더 보기 탭은 방향키로 선택하고 반복 일정의 주기를 수정할 수 있다", async ({ page }) => {
  const day = kstDateKey(new Date());
  await page.route(/\/api\/events\?/, (route) =>
    route.fulfill({
      json: {
        ok: true,
        events: [
          {
            id: "study-series",
            title: "정기 학습 모임",
            kind: "etc",
            startsAt: kstDateKeyToIso(day, "09:00"),
            endsAt: kstDateKeyToIso(day, "10:00"),
            confirmed: true,
            allDay: false,
            repeatGroupId: "study-series",
            repeatFrequency: "weekly",
            repeatUntil: addDaysToDateKey(day, 35),
          },
        ],
      },
    }),
  );
  await page.route("**/api/events/study-series", (route) => {
    const payload = route.request().postDataJSON();
    expect(payload.scope).toBe("following");
    expect(payload.repeat.frequency).toBe("monthly");
    return route.fulfill({ json: { ok: true, affected: 4 } });
  });
  await page.goto("/dev/campus-preview?view=calendar&scale=year");
  // Phones hide the year tab, so arrow keys start from the month tab there.
  const start = page.getByRole("tab", { name: isPhone(page) ? "월" : "년", exact: true });
  // Wait for the page to settle on its starting tab (phones switch from year to month first).
  await expect(start).toHaveAttribute("aria-selected", "true");
  await start.focus();
  await start.press("ArrowRight");
  const agenda = page.getByRole("tab", { name: "목록", exact: true });
  await expect(agenda).toBeFocused();
  await expect(agenda).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: /09:00 정기 학습 모임/ }).click();
  await page.getByRole("button", { name: "수정", exact: true }).click();
  const frequency = page.getByLabel("반복", { exact: true });
  await expect(frequency).toHaveValue("weekly");
  await frequency.selectOption("monthly");
  await expect(page.getByText("반복 변경은 이 일정부터 적용돼요.")).toBeVisible();
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await expect(frequency).toHaveCount(0);
});

test("휴대폰 월 보기는 칸 안 제목과 고른 날 목록을 누르지 않고 보여준다", async ({ page }) => {
  test.skip(!isPhone(page), "휴대폰 전용 배치");
  const today = kstDateKey(new Date());
  const tomorrow = addDaysToDateKey(today, 1);
  const fixtures: Partial<EventView>[] = [
    {
      id: "phone-class",
      kind: "class",
      title: "운영체제",
      courseName: "운영체제",
      location: "공학관 301",
      startsAt: kstDateKeyToIso(today, "09:00"),
      endsAt: kstDateKeyToIso(today, "10:15"),
    },
    {
      id: "phone-task",
      kind: "assignment",
      title: "스택 실습 보고서",
      startsAt: kstDateKeyToIso(tomorrow, "23:59"),
      endsAt: null,
    },
  ].map((event) => ({ ...event, allDay: false, confirmed: true })) as Partial<EventView>[];
  await page.route(/\/api\/events\?/, (route) =>
    route.fulfill({ json: { ok: true, events: fixtures } }),
  );
  await page.goto("/dev/campus-preview?view=calendar");
  await expect(page.getByRole("tab", { name: "월", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByRole("tab", { name: "년", exact: true })).toBeHidden();
  const grid = page.getByRole("region", { name: "월간 달력" });
  await expect(grid.getByText("운영체제", { exact: true })).toBeVisible();
  const box = await grid.boundingBox();
  expect(box?.y ?? 999).toBeLessThan(844 / 3);

  const list = page.getByRole("region", { name: /일 일정$/ });
  await expect(list.getByRole("button", { name: /09:00.*운영체제.*공학관 301/ })).toBeVisible();
  await expect(list.getByRole("button", { name: /시험·마감 모아보기/ })).toBeVisible();

  await grid
    .getByRole("button", { name: new RegExp(`${Number(tomorrow.slice(8))}일, 일정 1개`) })
    .click();
  await expect(list.getByRole("button", { name: /^23:59 과제 스택 실습 보고서/ })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const fold = page.getByRole("button", { name: "달력 전체 보기" });
  await expect(fold).toHaveAttribute("aria-expanded", "true");
  await fold.click();
  await expect(fold).toHaveAttribute("aria-expanded", "false");
  await expect(grid.locator("[data-day-bg]")).toHaveCount(7);
});

test("아이패드 세로 월 보기는 고른 날 목록을 달력 아래에 보여준다", async ({ page }) => {
  const width = page.viewportSize()?.width ?? 0;
  test.skip(width < 768 || width >= 1024, "아이패드 세로 전용 배치");
  const today = kstDateKey(new Date());
  const tomorrow = addDaysToDateKey(today, 1);
  const fixtures = [
    { id: "pad-class", kind: "class", title: "운영체제", day: today, time: "09:00" },
    { id: "pad-club", kind: "etc", title: "동아리 회의", day: tomorrow, time: "19:00" },
  ].map(({ day, time, ...event }) => ({
    ...event,
    startsAt: kstDateKeyToIso(day, time),
    endsAt: null,
    allDay: false,
    confirmed: true,
  })) as Partial<EventView>[];
  await page.route(/\/api\/events\?/, (route) =>
    route.fulfill({ json: { ok: true, events: fixtures } }),
  );
  await page.goto("/dev/campus-preview?view=calendar&scale=month");
  const list = page.getByRole("region", { name: /일 일정$/ });
  await expect(list.getByRole("button", { name: /09:00 운영체제/ })).toBeVisible();
  const grid = page.getByRole("region", { name: "월간 달력" });
  await grid
    .getByRole("button", { name: new RegExp(`${Number(tomorrow.slice(8))}일, 일정 1개`) })
    .click({ position: { x: 8, y: 8 } }); // the empty corner, not an event chip
  await expect(list.getByRole("button", { name: /19:00 동아리 회의/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /에 일정 추가$/ })).toBeVisible();
});
