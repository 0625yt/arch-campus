import { describe, expect, it } from "vitest";
import type { EventView } from "@/lib/data/events";
import type { StudyPlan, StudyTask, StudyWorkspace } from "@/lib/study-plan";
import { buildExamFocus, examFocusDetail } from "./exam-focus";

const COURSE = "11111111-1111-4111-8111-111111111111";
const EXAM = "22222222-2222-4222-8222-222222222222";
const now = new Date("2027-04-10T01:00:00Z"); // 10:00 KST, Saturday

const exam = (over: Partial<EventView> = {}) =>
  ({
    id: EXAM,
    kind: "exam",
    title: "운영체제 중간고사",
    startsAt: "2027-04-19T01:00:00Z",
    endsAt: null,
    allDay: false,
    courseId: COURSE,
    courseName: "운영체제",
    location: null,
    ...over,
  }) as unknown as EventView;

const task = (id: number, status: "pending" | "done", completedAt: string | null = null) =>
  ({
    id: `00000000-0000-4000-8000-00000000000${id}`,
    materialId: "33333333-3333-4333-8333-333333333333",
    kind: "study",
    title: `과제 ${id}`,
    minutes: 15,
    status,
    notBefore: "2027-04-10",
    completedAt,
    reflection: "",
  }) as StudyTask;

const workspace = (tasks: StudyTask[], over: Partial<StudyPlan> = {}): StudyWorkspace => ({
  revision: 1,
  dailyMinutes: 30,
  plans: [
    {
      id: "44444444-4444-4444-8444-444444444444",
      courseId: COURSE,
      title: "운영체제 중간고사",
      targetDate: "2027-04-19",
      scope: "",
      eventId: EXAM,
      materialIds: ["33333333-3333-4333-8333-333333333333"],
      createdAt: "2027-04-01T00:00:00.000Z",
      archived: false,
      tasks,
      ...over,
    },
  ],
});

describe("buildExamFocus", () => {
  it("skips exams more than two weeks away", () => {
    expect(buildExamFocus([exam({ startsAt: "2027-04-30T01:00:00Z" })], null, now)).toBeNull();
  });

  it("asks for a plan when the exam has none, prefilled with the exam", () => {
    const focus = buildExamFocus([exam()], null, now);
    expect(focus).toMatchObject({ days: 9, dDay: "D-9", today: null });
    expect(focus?.href).toBe(`/dashboard/study/plans?exam=${EXAM}`);
    expect(examFocusDetail(focus!)).toContain("계획을 만들면");
  });

  it("shows today's share within the daily budget", () => {
    const focus = buildExamFocus(
      [exam()],
      workspace([task(1, "pending"), task(2, "pending"), task(3, "pending")]),
      now,
    );
    // 30 minutes a day fits two 15-minute tasks today.
    expect(focus?.today).toEqual({ left: 2, minutes: 30, done: 0 });
    expect(examFocusDetail(focus!)).toBe("오늘 2개 남음, 약 30분");
    expect(focus?.href).toBe("/dashboard/study/plans");
  });

  it("counts what was finished today", () => {
    const focus = buildExamFocus(
      [exam()],
      workspace([task(1, "done", "2027-04-10T00:30:00Z"), task(2, "pending")]),
      now,
    );
    expect(focus?.today).toEqual({ left: 1, minutes: 15, done: 1 });
  });

  it("matches a plan made without the event by course and date", () => {
    const focus = buildExamFocus([exam()], workspace([task(1, "pending")], { eventId: null }), now);
    expect(focus?.today?.left).toBe(1);
  });

  it("picks the nearest exam and drops one that already started today", () => {
    const started = exam({ id: "x", title: "오늘 시험", startsAt: "2027-04-10T00:00:00Z" });
    const later = exam({ id: "y", title: "다음 시험", startsAt: "2027-04-12T01:00:00Z" });
    expect(buildExamFocus([exam(), later, started], null, now)?.title).toBe("다음 시험");
  });

  it("does not prefill an academic calendar exam", () => {
    const focus = buildExamFocus([exam({ id: "academic-1", courseId: null })], null, now);
    expect(focus?.href).toBe("/dashboard/study/plans");
  });
});
