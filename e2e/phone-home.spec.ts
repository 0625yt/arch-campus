import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

/** Wednesday 10:48 KST: 자료구조 is over, 확률과 통계 (13:00) comes next. */
const AT = "2026-12-09T01:48:00Z";
const HOME = `/dev/campus-preview?demo=week&at=${AT}`;

test("홈은 오늘 일정 전체를 블록으로 쌓아 보여주고, 블록을 누르면 그 일정을 알려준다", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(AT));
  await page.goto(HOME);
  await expect(page.getByRole("heading", { level: 1, name: /12월 9일/ })).toBeAttached();

  const table = page.getByRole("region", { name: "이번 주 시간표" });
  await expect(table.getByRole("heading", { name: "오늘 4개 남았어요" })).toBeVisible();
  await expect(table.getByRole("button", { name: "12월 9일 수요일", exact: true })).toHaveAttribute(
    "aria-current",
    "date",
  );
  // Classes, a meeting, a job and a deadline, all without scrolling.
  for (const name of [
    /^자료구조, 9:00부터 10:30까지, 공학관 302, 끝남$/,
    /^확률과 통계, 13:00부터/,
    /^팀플 회의, 15:00부터/,
    /^카페 알바, 17:00부터/,
    /^과제, 스택 보고서, 23:59까지$/,
  ])
    await expect(table.getByRole("button", { name })).toBeInViewport({ ratio: 0.99 });

  await expect(table.getByRole("heading", { name: "확률과 통계" })).toBeInViewport();
  await expect(table.getByRole("link", { name: "과목 자료" })).toHaveAttribute(
    "href",
    "/dashboard/study/preview-statistics",
  );
  await table.getByRole("button", { name: /^카페 알바/ }).click();
  await expect(table.getByRole("heading", { name: "카페 알바" })).toBeVisible();
  await expect(table.getByText("정문 앞")).toBeVisible();
  await expect(table.getByText("6시간 12분 뒤")).toBeVisible();

  await expect(page.getByRole("textbox", { name: /일정이나 할 일을 문장으로 적기/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()?.width ?? 1280,
  );
});

test("바쁜 날은 겹치는 일정과 나머지 일정까지 모두 알려주고, 빈 날은 비었다고 말한다", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(AT));
  await page.goto(HOME);
  const table = page.getByRole("region", { name: "이번 주 시간표" });
  await table.getByRole("button", { name: "12월 10일 목요일", exact: true }).click();
  await expect(table.getByRole("heading", { name: "내일 일정 7개" })).toBeVisible();
  await table.getByRole("button", { name: /^교수님 면담.*30분 겹침/ }).click();
  await expect(table.getByText("캡스톤 프로젝트 일정과 30분 겹쳐요")).toBeVisible();

  await table.getByRole("button", { name: "12월 11일 금요일", exact: true }).click();
  await table.getByRole("button", { name: "나머지 일정 4개 보기" }).click();
  await expect(table.getByRole("link", { name: /독후감/ })).toBeVisible();

  await table.getByRole("button", { name: "12월 12일 토요일", exact: true }).click();
  await expect(table.getByRole("heading", { name: "토요일은 비었어요" })).toBeVisible();

  // Every name stays inside the picture and clear of the one below it.
  for (const day of ["10일 목요일", "11일 금요일", "9일 수요일"]) {
    await table.getByRole("button", { name: `12월 ${day}`, exact: true }).click();
    await expect
      .poll(() =>
        table.locator("[data-block] b").evaluateAll((names) => {
          const boxes = names
            .map((name) => name.getBoundingClientRect())
            .toSorted((a, b) => a.top - b.top);
          return boxes.every(
            (box, i) => box.right <= innerWidth && (!i || box.top >= boxes[i - 1].bottom - 1),
          );
        }),
      )
      .toBe(true);
  }
});

test("한 주는 일곱 개로 쌓여 있고, 하나를 누르면 그날이 열린다", async ({ page }) => {
  await page.clock.setFixedTime(new Date(AT));
  await page.goto(HOME);
  const table = page.getByRole("region", { name: "이번 주 시간표" });
  await table.getByRole("button", { name: "한 주", exact: true }).click();
  const week = table.getByRole("list", { name: "한 주", exact: true });
  await expect(week.getByRole("button")).toHaveCount(7);
  await expect(week.getByRole("button").last()).toBeInViewport();
  await expect(table.getByRole("list", { name: "요일별 일정" }).getByRole("button")).toHaveCount(7);
  await week.getByRole("button", { name: /^12월 8일 화요일, 인터랙션 디자인, 대학 영어/ }).click();
  await expect(table.getByRole("heading", { name: "화요일 일정 3개" })).toBeVisible();
  await expect(table.getByRole("button", { name: /^동아리 모임, 18:00/ })).toBeVisible();
});

test("브라우저 막대가 보이는 짧은 화면에서도 다음 일정 버튼이 입력 줄에 가리지 않는다", async ({
  page,
}) => {
  test.skip(page.viewportSize()!.width >= 768, "휴대폰에서만 입력 줄이 떠 있다");
  await page.setViewportSize({ width: 390, height: 700 });
  // Fixed at 15:48 KST, with a job next: on the real clock the next plan, and its button, change by the hour.
  const at = "2026-12-09T06:48:00Z";
  await page.clock.setFixedTime(new Date(at));
  await page.goto(`/dev/campus-preview?demo=today&at=${at}`);
  const action = page.getByRole("link", { name: "일정 보기" }).first();
  await expect(action).toBeVisible();
  const entry = page.getByPlaceholder("일정이나 할 일 적기");
  await expect
    .poll(async () => {
      const [a, b] = await Promise.all([action.boundingBox(), entry.boundingBox()]);
      return a && b ? a.y + a.height < b.y : false;
    })
    .toBe(true);
});
