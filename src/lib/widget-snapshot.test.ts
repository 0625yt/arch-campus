import { describe, expect, it } from "vitest";
import {
  buildWidgetSnapshot,
  endOfKstDayIso,
  type WidgetCourseInput,
  type WidgetEventInput,
  widgetQuestionText,
  widgetTermLabel,
} from "./widget-snapshot";

const course = (over: Partial<WidgetCourseInput> = {}): WidgetCourseInput => ({
  id: "secret-course-id",
  name: "운영체제",
  professor: "홍길동",
  color: "#4F7CFF",
  location: null,
  schedule: ["월 09:00-10:15 | 공학관 301", "수 09:00-10:15"],
  category: "semester",
  ...over,
});

const ev = (over: Partial<WidgetEventInput> = {}): WidgetEventInput => ({
  kind: "assignment",
  title: "과제",
  startsAt: "2026-12-12T14:59:00.000Z",
  allDay: false,
  ...over,
});

// 2026-12-11 00:10 KST
const now = new Date("2026-12-10T15:10:00.000Z");
const base = { courses: [], events: [], reviewDue: 0, now, termLabel: "2026 2학기" };

describe("buildWidgetSnapshot", () => {
  it("maps the timetable, sorted by weekday then start, with room fallback", () => {
    const snap = buildWidgetSnapshot({
      ...base,
      courses: [
        course(),
        course({ name: "자료구조", schedule: ["화 13:00-14:15"], location: "본관" }),
      ],
    });
    expect(snap.version).toBe(1);
    expect(snap.classes).toEqual([
      {
        weekday: "MON",
        start: 540,
        end: 615,
        name: "운영체제",
        room: "공학관 301",
        color: "#4F7CFF",
      },
      { weekday: "TUE", start: 780, end: 855, name: "자료구조", room: "본관", color: "#4F7CFF" },
      { weekday: "WED", start: 540, end: 615, name: "운영체제", room: null, color: "#4F7CFF" },
    ]);
  });

  it("ignores personal courses and caps classes at 60", () => {
    const many = Array.from({ length: 70 }, (_, i) =>
      course({ id: `c${i}`, schedule: ["월 09:00-10:00"] }),
    );
    expect(buildWidgetSnapshot({ ...base, courses: many }).classes).toHaveLength(60);
    const personal = buildWidgetSnapshot({ ...base, courses: [course({ category: "personal" })] });
    expect(personal.classes).toEqual([]);
  });

  it("picks the 3 soonest non-class events within 14 days, all-day ones due at KST day end", () => {
    const events = [
      ev({ title: "d", startsAt: "2026-12-20T00:00:00.000Z" }),
      ev({ title: "a", startsAt: "2026-12-11T01:00:00.000Z" }),
      ev({ title: "class", kind: "class", startsAt: "2026-12-11T02:00:00.000Z" }),
      ev({ title: "allday", allDay: true, startsAt: "2026-12-11T03:00:00.000Z" }),
      ev({ title: "past", startsAt: "2026-12-10T10:00:00.000Z" }),
      ev({ title: "far", startsAt: "2026-12-26T00:00:00.000Z" }),
      ev({ title: "c", startsAt: "2026-12-15T00:00:00.000Z" }),
      ev({ title: "b", startsAt: "2026-12-13T00:00:00.000Z" }),
    ];
    const snap = buildWidgetSnapshot({ ...base, events });
    expect(snap.deadlines.map((d) => d.title)).toEqual(["a", "allday", "b"]);
    expect(snap.deadlines[1]?.dueAt).toBe("2026-12-11T14:59:00.000Z");
    expect(snap.deadlines[0]).toEqual({
      title: "a",
      dueAt: "2026-12-11T01:00:00.000Z",
      kind: "assignment",
    });
  });

  it("picks the nearest exam within 60 days by KST date", () => {
    const events = [
      ev({ kind: "exam", title: "late", startsAt: "2027-03-01T00:00:00.000Z" }),
      ev({ kind: "exam", title: "later", startsAt: "2026-12-30T00:00:00.000Z" }),
      ev({ kind: "exam", title: "기말", startsAt: "2026-12-15T15:30:00.000Z" }),
    ];
    // 15:30Z is 00:30 KST on the 16th
    expect(buildWidgetSnapshot({ ...base, events }).exam).toEqual({
      title: "기말",
      date: "2026-12-16",
    });
    expect(buildWidgetSnapshot({ ...base, events: [events[0]] }).exam).toBeNull();
  });

  it("uses KST date boundaries near midnight", () => {
    const before = buildWidgetSnapshot({ ...base, now: new Date("2026-12-10T14:59:59.000Z") });
    const after = buildWidgetSnapshot({ ...base, now: new Date("2026-12-10T15:00:00.000Z") });
    expect(before.dateKey).toBe("2026-12-10");
    expect(after.dateKey).toBe("2026-12-11");
    expect(endOfKstDayIso(new Date("2026-12-10T14:59:59.000Z"))).toBe("2026-12-10T15:00:00.000Z");
    // an exam later today (KST) still counts; one that started yesterday KST does not
    const today = buildWidgetSnapshot({
      ...base,
      now: new Date("2026-12-10T14:59:59.000Z"),
      events: [ev({ kind: "exam", title: "오늘", startsAt: "2026-12-10T14:00:00.000Z" })],
    });
    expect(today.exam?.date).toBe("2026-12-10");
    const yesterday = buildWidgetSnapshot({
      ...base,
      events: [ev({ kind: "exam", title: "어제", startsAt: "2026-12-10T14:00:00.000Z" })],
    });
    expect(yesterday.exam).toBeNull();
  });

  it("clamps reviewDue and exposes no ids or secret fields", () => {
    const snap = buildWidgetSnapshot({
      ...base,
      reviewDue: -3,
      courses: [course()],
      events: [ev({ kind: "exam" })],
    });
    expect(snap.reviewDue).toBe(0);
    expect(Object.keys(snap).sort()).toEqual(
      [
        "classes",
        "dateKey",
        "deadlines",
        "exam",
        "generatedAt",
        "reviewDue",
        "reviewQuestion",
        "termLabel",
        "version",
      ].sort(),
    );
    const json = JSON.stringify(snap);
    expect(json).not.toContain("secret-course-id");
    expect(json).not.toContain("홍길동");
    expect(json).not.toMatch(/"id"|token|professor/i);
  });

  it("labels terms", () => {
    expect(widgetTermLabel(2026, "fall")).toBe("2026 2학기");
    expect(widgetTermLabel(2026, "spring")).toBe("2026 1학기");
  });
});

describe("review question", () => {
  it("carries the first question text and topic only while questions are due", () => {
    const snap = buildWidgetSnapshot({
      ...base,
      reviewDue: 3,
      reviewQuestion: { topic: "교착 상태", stem: "교착   상태의\n네 가지 **조건**은?  $P$" },
    });
    expect(snap.reviewQuestion).toEqual({
      topic: "교착 상태",
      text: "교착 상태의 네 가지 조건은? P",
    });
    expect(
      buildWidgetSnapshot({ ...base, reviewQuestion: { topic: "t", stem: "아무 문제나 하나" } })
        .reviewQuestion,
    ).toBeNull();
    expect(buildWidgetSnapshot({ ...base, reviewDue: 2 }).reviewQuestion).toBeNull();
  });

  it("cuts long text at a word with an ellipsis and keeps Hangul whole", () => {
    const long = "가나다 ".repeat(40);
    const text = widgetQuestionText(long);
    expect(Array.from(text).length).toBeLessThanOrEqual(90);
    expect(text.endsWith("…")).toBe(true);
    expect(text).not.toMatch(/\s…$/);
    expect(widgetQuestionText("짧은 문제")).toBe("짧은 문제");
  });
});
