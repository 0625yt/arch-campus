import { describe, expect, it } from "vitest";
import {
  buildTimetable,
  findNowAndNext,
  formatScheduleString,
  layoutCourseSlots,
  parseScheduleString,
  scheduleSummary,
} from "./timetable-grid";

describe("timetable dashboard parsing", () => {
  it("rejects impossible clock values even when the shape looks valid", () => {
    expect(parseScheduleString("월 25:00-26:00")).toBeNull();
    expect(parseScheduleString("화 09:60-10:30")).toBeNull();
    expect(parseScheduleString("수 11:00-10:00")).toBeNull();
  });

  it("keeps weekend and late classes in the visible range", () => {
    const timetable = buildTimetable([
      {
        id: "course",
        name: "야간 세미나",
        professor: null,
        location: null,
        color: null,
        schedule: ["토 18:30-21:30"],
      },
    ]);
    expect(timetable.activeWeekdays).toEqual(["SAT"]);
    expect(timetable.hourStart).toBe(18);
    expect(timetable.hourEnd).toBe(22);
  });
});

it("finds the next day or week on a recurring timetable while preserving the today-only lookup", () => {
  const schedule = buildTimetable([
    { id: "monday", name: "세미나", professor: null, color: null, schedule: ["월 10:00-11:00"] },
  ]);
  const sunday = new Date("2026-11-22T10:00:00Z");
  const afterClass = new Date("2026-11-23T03:00:00Z");
  expect(findNowAndNext(schedule, sunday).next).toBeNull();
  expect(findNowAndNext(schedule, sunday, true).next?.courseId).toBe("monday");
  expect(findNowAndNext(schedule, afterClass, true).next?.courseId).toBe("monday");
});

it("keeps linked overlaps side by side and returns to full width at a shared boundary", () => {
  const { slots } = buildTimetable(
    [
      ["a", "월 09:00-10:00"],
      ["b", "월 09:30-11:00"],
      ["c", "월 10:30-11:30"],
      ["d", "월 11:30-12:00"],
    ].map(([id, schedule]) => ({
      id,
      name: id,
      schedule: [schedule],
      color: null,
      professor: null,
    })),
  );
  expect(
    layoutCourseSlots([...slots].reverse()).map(({ course, lane, laneCount }) => [
      course.courseId,
      lane,
      laneCount,
    ]),
  ).toEqual([
    ["a", 0, 2],
    ["b", 1, 2],
    ["c", 0, 2],
    ["d", 0, 1],
  ]);
});

it("keeps per-meeting rooms when reading the saved timetable", () => {
  const result = buildTimetable([
    {
      id: "one",
      name: "자료구조",
      professor: null,
      location: "기본 강의실",
      color: null,
      schedule: [
        formatScheduleString("목", "14:00", "14:50", "403호"),
        formatScheduleString("금", "16:00", "17:50", "410호"),
        "월 09:00-09:50",
      ],
    },
  ]);
  expect(result.slots.map(({ location }) => location)).toEqual(["403호", "410호", "기본 강의실"]);
});

it("says days that share a time once", () => {
  expect(scheduleSummary(["월 09:00-10:30", "수 09:00-10:30 | 302호", "금 13:00-14:00"])).toBe(
    "월, 수 09:00-10:30, 금 13:00-14:00",
  );
  expect(scheduleSummary(["온라인"])).toBe("온라인");
  expect(scheduleSummary(null)).toBe("");
});
