import { describe, expect, it } from "vitest";
import { decayCurvePath, retrievability, summarizeMemory } from "./memory-curve";

const NOW = new Date("2026-12-07T00:00:00Z");
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();

describe("retrievability", () => {
  it("is 1 right after a review and 0.9 after one stability period", () => {
    expect(retrievability(0, 5)).toBe(1);
    expect(retrievability(5, 5)).toBeCloseTo(0.9, 5);
  });
  it("is 0 for cards without stability", () => {
    expect(retrievability(3, 0)).toBe(0);
  });
  it("never goes up with time", () => {
    expect(retrievability(30, 5)).toBeLessThan(retrievability(10, 5));
  });
});

describe("summarizeMemory", () => {
  it("counts cards and due cards and averages reviewed retrievability", () => {
    const summary = summarizeMemory(
      [
        {
          courseId: "a",
          courseName: "운영체제",
          dueAt: daysAgo(1),
          stability: 5,
          lastReviewAt: daysAgo(5),
        },
        {
          courseId: "a",
          courseName: "운영체제",
          dueAt: daysAgo(-3),
          stability: 5,
          lastReviewAt: daysAgo(0),
        },
        {
          courseId: "a",
          courseName: "운영체제",
          dueAt: daysAgo(0),
          stability: 0,
          lastReviewAt: null,
        },
      ],
      NOW,
    );
    expect(summary.totalCards).toBe(3);
    expect(summary.totalDue).toBe(2);
    expect(summary.courses[0]).toMatchObject({ cardCount: 3, dueCount: 2 });
    // (0.9 + 1) / 2 = 0.95
    expect(summary.courses[0].retention).toBe(95);
    expect(summary.dueCourses).toEqual([
      { courseId: summary.courses[0].courseId, courseName: "운영체제", dueCount: 2, retention: 95 },
    ]);
  });
  it("keeps retention null when nothing was reviewed and returns the top courses by size", () => {
    const mk = (id: string, n: number) =>
      Array.from({ length: n }, () => ({
        courseId: id,
        courseName: id,
        dueAt: daysAgo(-1),
        stability: 0,
        lastReviewAt: null,
      }));
    const summary = summarizeMemory(
      [...mk("a", 1), ...mk("b", 4), ...mk("c", 3), ...mk("d", 2)],
      NOW,
    );
    expect(summary.courses.map((c) => c.courseId)).toEqual(["b", "c", "d"]);
    expect(summary.courses[0].retention).toBeNull();
  });
});

describe("decayCurvePath", () => {
  it("starts high on the left and ends at the given percent on the right", () => {
    const d = decayCurvePath(50, 84, 34, 7);
    const points = d.split(/(?=[ML])/).map((s) => s.slice(1).split(" ").map(Number));
    expect(points[0][1]).toBeCloseTo(34 - 3 - 26, 1);
    // 50% of the 26px plot height above the bottom padding
    expect(points[points.length - 1][1]).toBeCloseTo(34 - 3 - 0.5 * 26, 0);
    expect(points[points.length - 1][0]).toBeCloseTo(84, 1);
  });
});
