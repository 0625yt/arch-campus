import { describe, expect, it } from "vitest";
import { buildWeekGrid, nameLines, WEEK_GRID } from "./week-timetable-model";

const course = (name: string, schedule: string[], category = "semester") => ({
  id: name,
  name,
  professor: null,
  color: null,
  schedule,
  category,
});

describe("nameLines", () => {
  it("keeps words whole and breaks only words wider than the column", () => {
    expect(nameLines("자료구조", 48)).toBe(1);
    expect(nameLines("확률과 통계", 48)).toBe(2);
    expect(nameLines("데이터베이스", 48)).toBe(2);
  });
});

describe("buildWeekGrid", () => {
  it("is empty without a class time", () => {
    expect(buildWeekGrid([course("자료구조", [])], 1)).toBeNull();
    expect(buildWeekGrid([course("토익", ["월 09:00-10:00"], "personal")], 1)).toBeNull();
  });

  it("shows Monday to Friday, and a weekend day only when it has a class", () => {
    const weekdays = buildWeekGrid([course("자료구조", ["월 09:00-10:30"])], 5);
    expect(weekdays?.columns.map((c) => [c.weekday, c.offset])).toEqual([
      ["MON", -4],
      ["TUE", -3],
      ["WED", -2],
      ["THU", -1],
      ["FRI", 0],
    ]);
    const saturday = buildWeekGrid([course("자료구조", ["토 09:00-10:30"])], 5);
    expect(saturday?.columns.at(-1)?.weekday).toBe("SAT");
  });

  it("opens today, or the next day with a class", () => {
    const courses = [course("자료구조", ["월 09:00-10:30", "목 09:00-10:30"])];
    expect(buildWeekGrid(courses, 1)?.focus).toBe("MON");
    expect(buildWeekGrid(courses, 2)?.focus).toBe("THU");
    expect(buildWeekGrid(courses, 5)?.focus).toBe("MON");
    // On a Saturday without classes the coming week shows.
    const saturday = buildWeekGrid(courses, 6);
    expect([saturday?.focus, saturday?.columns[0].offset]).toEqual(["MON", 2]);
  });

  it("grows the hour so a long name in a short class still fits", () => {
    const short = buildWeekGrid([course("자료구조", ["월 09:00-10:30"])], 1);
    expect(short?.hourHeight).toBe(WEEK_GRID.minHour);
    const long = buildWeekGrid([course("컴퓨터 네트워크 실습", ["월 09:00-09:50"])], 1);
    expect(long?.hourHeight).toBeGreaterThan(WEEK_GRID.minHour);
    expect(long?.hourHeight).toBeLessThanOrEqual(WEEK_GRID.maxHour);
  });
});
