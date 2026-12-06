import { describe, expect, it } from "vitest";
import { recommendGapStudy } from "./gap-study";

const studio = { courseId: "studio", courseName: "설계", dueCount: 20, retention: 0.8 };
const history = { courseId: "history", courseName: "건축사", dueCount: 3, retention: 0.3 };

describe("recommendGapStudy", () => {
  it("requires 20 free minutes and leaves time for travel", () => {
    const input = { nextCourseId: null, courses: [studio] };
    expect(recommendGapStudy({ ...input, minutesFree: 19 })).toBeNull();
    expect(recommendGapStudy({ ...input, minutesFree: 20 })).toEqual({
      courseId: "studio",
      courseName: "설계",
      cards: 6,
      minutes: 9,
      reason: "most-due",
    });
  });

  it("prioritizes the next class even when another course has more due cards", () => {
    expect(
      recommendGapStudy({ minutesFree: 30, nextCourseId: "history", courses: [studio, history] }),
    ).toEqual({
      courseId: "history",
      courseName: "건축사",
      cards: 3,
      minutes: 5,
      reason: "next-class",
    });
  });

  it("ranks by due count before retention and skips a next class with no due cards", () => {
    const next = { ...history, courseId: "next", dueCount: 0 };
    expect(
      recommendGapStudy({ minutesFree: 30, nextCourseId: "next", courses: [history, next, studio] })
        ?.courseId,
    ).toBe("studio");
  });

  it("ranks lower retention first and treats null as zero", () => {
    const lowerRetention = { ...history, courseName: "재료", dueCount: studio.dueCount };
    const unknownRetention = {
      ...studio,
      courseId: "unknown",
      courseName: "측량",
      retention: null,
    };
    const input = { minutesFree: 30, nextCourseId: null };
    expect(recommendGapStudy({ ...input, courses: [studio, lowerRetention] })?.courseId).toBe(
      "history",
    );
    expect(
      recommendGapStudy({ ...input, courses: [lowerRetention, unknownRetention] })?.courseId,
    ).toBe("unknown");
  });

  it("breaks remaining ties by Korean course name and preserves input order", () => {
    const tied = { ...history, dueCount: studio.dueCount, retention: studio.retention };
    const courses = [studio, tied];
    expect(recommendGapStudy({ minutesFree: 30, nextCourseId: null, courses })?.courseId).toBe(
      "history",
    );
    expect(courses).toEqual([studio, tied]);
  });

  it("returns null when no course has due cards", () => {
    const courses = [
      { ...studio, dueCount: 0 },
      { ...history, dueCount: -1 },
    ];
    expect(recommendGapStudy({ minutesFree: 30, nextCourseId: "studio", courses })).toBeNull();
    expect(recommendGapStudy({ minutesFree: 30, nextCourseId: null, courses: [] })).toBeNull();
  });

  it("rounds capacity down and study time up", () => {
    expect(
      recommendGapStudy({ minutesFree: 21, nextCourseId: null, courses: [studio] }),
    ).toMatchObject({ cards: 7, minutes: 11 });
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    "returns null for non-finite free time (%s)",
    (minutesFree) => {
      expect(recommendGapStudy({ minutesFree, nextCourseId: null, courses: [studio] })).toBeNull();
    },
  );
});
