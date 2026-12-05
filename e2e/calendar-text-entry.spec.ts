import { expect, test } from "@playwright/test";
import type { EventView } from "../src/lib/data/events";

test.use({ serviceWorkers: "block", timezoneId: "America/Los_Angeles" });

test("문장으로 만든 일정을 한국 시간으로 검토하고 실패한 일정만 다시 저장한다", async ({
  page,
}) => {
  const startsAt = "2027-01-19T15:00:00+09:00";
  const endsAt = "2027-01-19T16:00:00+09:00";
  const events = [
    { title: "통계 과제 제출", kind: "assignment", starts_at: startsAt, ends_at: endsAt },
    { title: "프로젝트 회의", kind: "etc", starts_at: "2027-01-19T19:00:00+09:00", ends_at: null },
  ];
  const text =
    "2027년 1월 19일 오후 3시부터 4시까지 통계 과제 제출\n같은 날 저녁 7시 프로젝트 회의";
  const requests: {
    request_id: string;
    title: string;
    starts_at: string;
    ends_at: string | null;
  }[] = [];
  const saved = new Map<string, EventView>();
  let loseResponse = true;

  await page.route("**/api/events/draft", (route) => {
    expect(route.request().postDataJSON()).toEqual({ text });
    return route.fulfill({
      json: {
        ok: true,
        events: events.map((event) => ({
          ...event,
          all_day: false,
          notes: null,
          weight_percent: null,
          confidence: 0.9,
        })),
      },
    });
  });
  await page.route(/\/api\/events(?:\?.*)?$/, async (route) => {
    const request = route.request();
    if (request.method() === "GET") {
      const query = new URL(request.url()).searchParams;
      const from = query.get("from");
      const to = query.get("to");
      const visible = [...saved.values()].filter(
        (event) => from && to && event.startsAt >= from && event.startsAt < to,
      );
      return route.fulfill({ json: { ok: true, events: visible } });
    }
    const body = request.postDataJSON();
    requests.push(body);
    saved.set(body.request_id, {
      id: body.request_id,
      courseId: null,
      courseName: null,
      courseColor: null,
      courseTermStart: null,
      courseTermEnd: null,
      kind: body.kind,
      title: body.title,
      startsAt: body.starts_at,
      endsAt: body.ends_at,
      notes: null,
      allDay: false,
      weightPercent: null,
      confidence: null,
      confirmed: true,
      sourceMaterialId: null,
      sourceMaterialTitle: null,
      sourceMaterialType: null,
      color: null,
      location: null,
      recurrenceRule: null,
      reminderMinutes: null,
    });
    if (body.title === events[1].title && loseResponse) {
      loseResponse = false;
      return route.abort("failed");
    }
    return route.fulfill({ json: { ok: true, event: { id: body.request_id, title: body.title } } });
  });

  await page.goto("/dev/campus-preview?view=calendar&scale=month");
  const entry = page.getByRole("button", { name: /문장으로 일정 추가/ });
  await expect(entry).toBeInViewport({ ratio: 1 });
  if (page.viewportSize()!.width < 640) {
    const quickAdd = page.getByRole("button", { name: "일정 추가", exact: true });
    await expect(quickAdd).toBeInViewport({ ratio: 1 });
    await expect
      .poll(() =>
        quickAdd.evaluate((button) => window.innerHeight - button.getBoundingClientRect().bottom),
      )
      .toBeGreaterThanOrEqual(70);
  }
  await entry.click();
  const manual = page.getByRole("dialog", { name: "새 일정" });
  await page.getByRole("button", { name: "직접 적기" }).click();
  await expect(manual).toBeVisible();
  await manual.getByRole("button", { name: "취소" }).click();

  await entry.click();
  const dialog = page.getByRole("dialog", { name: "문장으로 일정 추가" });
  await dialog.getByRole("textbox", { name: "일정 문장" }).fill(text);
  await dialog.getByRole("button", { name: "일정 미리보기" }).click();
  await expect(dialog.getByRole("heading", { name: "일정을 확인하고 추가하세요" })).toBeFocused();
  await expect(dialog.getByText("1월 19일 화 · 15:00 ~ 16:00")).toBeVisible();
  expect(requests).toHaveLength(0);

  const first = dialog.getByRole("listitem").filter({ hasText: events[0].title });
  await first.getByRole("button", { name: "편집" }).click();
  await first.getByLabel("종료 (선택)").fill("2027-01-19T14:00");
  await dialog.getByRole("button", { name: "2개 캘린더에 추가" }).click();
  await expect(dialog.getByRole("alert")).toContainText("종료 시간은 시작 시간보다 늦어야");
  expect(requests).toHaveLength(0);
  await first.getByLabel("종료 (선택)").fill("2027-01-19T16:00");
  await first.getByRole("button", { name: "편집 접기" }).click();

  await first.getByText(events[0].title, { exact: true }).click();
  await expect(dialog.getByRole("button", { name: "1개 캘린더에 추가" })).toBeEnabled();
  await first.getByText(events[0].title, { exact: true }).click();
  await dialog.getByRole("button", { name: "2개 캘린더에 추가" }).click();

  await expect(dialog.getByText("1개 추가됨")).toBeVisible();
  await expect(dialog.getByRole("alert")).toContainText("저장했는지 확인하지 못했어요");
  await expect(first).toHaveCount(0);
  await dialog.getByRole("button", { name: "1개 캘린더에 추가" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: "일정 2개" })).toContainText("1월 19일");
  await expect(page.getByRole("heading", { name: "2027년 1월" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: /1월 19일, 일정 2개.*통계 과제 제출.*프로젝트 회의/ }),
  ).toBeVisible();

  expect(requests.map((request) => request.title)).toEqual([
    events[0].title,
    events[1].title,
    events[1].title,
  ]);
  expect(requests[0]).toMatchObject({
    starts_at: "2027-01-19T06:00:00.000Z",
    ends_at: "2027-01-19T07:00:00.000Z",
  });
  expect(requests[1].request_id).toBe(requests[2].request_id);
  expect(saved.size).toBe(2);
});
