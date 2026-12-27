import { describe, expect, it } from "vitest";
import type { EventView } from "@/lib/data/events";
import { buildDayFlow, deriveNowState, formatCountdownBig, formatKoreanClock } from "./home-model";

const courses = [
  {
    id: "ds",
    name: "자료구조",
    professor: null,
    location: "공학관 302",
    color: null,
    schedule: ["월 09:00-10:30"],
    category: "semester",
  },
  {
    id: "db",
    name: "데이터베이스",
    professor: null,
    location: null,
    color: null,
    schedule: ["월 13:00-14:30", "화 09:00-10:00"],
    category: "semester",
  },
];

// 2026-12-07 is a Monday; KST = UTC+9.
const at = (hhmm: string) => new Date(`2026-12-07T${hhmm}:00+09:00`);

describe("deriveNowState", () => {
  it("counts down before the first class", () => {
    expect(deriveNowState(courses, at("07:20"))).toMatchObject({
      kind: "before",
      minutesUntil: 100,
    });
  });
  it("tracks progress during a class", () => {
    const s = deriveNowState(courses, at("09:45"));
    expect(s).toMatchObject({ kind: "during", elapsed: 45, remaining: 45 });
  });
  it("says the class just ended for 90 minutes", () => {
    expect(deriveNowState(courses, at("11:20")).kind).toBe("after");
    const after = deriveNowState(courses, at("11:20"));
    if (after.kind === "after" && after.next) {
      expect(after.minutesUntilNext).toBe(after.next.startMinute - (11 * 60 + 20));
    }
  });
  it("shows the free gap between classes afterwards", () => {
    expect(deriveNowState(courses, at("12:15"))).toMatchObject({ kind: "gap", minutesFree: 45 });
  });
  it("points at tomorrow once today is over", () => {
    expect(deriveNowState(courses, at("20:00"))).toMatchObject({ kind: "tomorrow" });
  });
  it("is calm without any timetable", () => {
    expect(deriveNowState([], at("10:00")).kind).toBe("none");
  });
});

describe("buildDayFlow", () => {
  const event = {
    id: "e1",
    kind: "assignment",
    title: "보고서",
    startsAt: "2026-12-07T08:00:00Z",
    endsAt: null,
    allDay: false,
    courseName: null,
    location: null,
  } as unknown as EventView;

  it("inserts a dashed gap row and marks the current class", () => {
    const rows = buildDayFlow(courses, [], at("09:30"));
    expect(rows.map((r) => r.type)).toEqual(["class", "free", "class"]);
    expect(rows[0]).toMatchObject({ current: true, time: "지금" });
    expect(rows[1].title).toBe("빈 2시간 30분");
  });
  it("highlights the gap when now falls inside it", () => {
    const rows = buildDayFlow(courses, [], at("11:00"));
    expect(rows[1]).toMatchObject({ type: "free", current: true, time: "지금" });
    expect(rows[1].title).toBe("빈 시간 2시간 남음");
    expect(rows[0].past).toBe(true);
  });
  it("shows a now-line, not free time, before a point deadline", () => {
    // assignment due 17:00 KST, 2.5h after class two ends: the wait is not "free time".
    const rows = buildDayFlow(courses, [event], at("14:45"));
    expect(rows.some((r) => r.type === "free" && r.startMinute >= 14 * 60)).toBe(false);
    expect(rows.some((r) => r.type === "now")).toBe(true);
  });
});

describe("formatters", () => {
  it("formats the countdown", () => {
    expect(formatCountdownBig(100)).toBe("1:40");
    expect(formatCountdownBig(25)).toBe("25분");
  });
  it("formats Korean clock times", () => {
    expect(formatKoreanClock(9 * 60)).toBe("오전 9시");
    expect(formatKoreanClock(13 * 60 + 30)).toBe("오후 1시 30분");
  });
});
