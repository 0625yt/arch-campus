import { expect, test } from "@playwright/test";

test.skip(Boolean(process.env.E2E_BASE_URL), "로컬 입력 흐름 회귀");

test("파일 없이 0학점 강의를 기존 시간표에 추가 요청한다", async ({ page }) => {
  await page.route("**/api/timetable/confirm", async (route) => {
    const body = route.request().postDataJSON();
    expect(body.mode).toBe("add");
    expect(body.sourceMaterialId).toBeNull();
    expect(body.courses).toMatchObject([
      {
        name: "채플",
        credits: 0,
        slots: [{ weekday: "TUE", startTime: "16:00", endTime: "16:50", location: "208호" }],
      },
    ]);
    await route.fulfill({ json: { ok: true, insertedCourses: 1, insertedEvents: 16 } });
  });
  await page.goto("/dashboard/calendar/import?kind=timetable&term=2026-fall");
  await page.getByRole("button", { name: "파일 없이 직접 입력" }).click();
  await page.getByRole("textbox", { name: "과목명" }).fill("채플");
  await page.getByLabel("수업 1 요일").selectOption("TUE");
  await page.getByLabel("수업 1 시작 시간").fill("16:00");
  await page.getByLabel("수업 1 종료 시간").fill("16:50");
  await page.getByLabel("이 수업의 강의실").fill("208호");
  await page.getByLabel("이수학점").selectOption("0");
  await page.getByRole("button", { name: "과목 담기" }).click();
  await expect(page.getByRole("list", { name: "입력한 과목" })).toContainText("채플");
  await page.getByRole("button", { name: "1개 과목 저장" }).click();
  await expect(page.getByText("강의 등록 완료.")).toBeVisible();
});
