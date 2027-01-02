import { describe, expect, it } from "vitest";
import { buildDigestBody, buildReviewNudgeBody, formatClock } from "./daily-digest";

describe("formatClock", () => {
  it.each([
    [0, "오전 12시"],
    [540, "오전 9시"],
    [720, "오후 12시"],
    [780, "오후 1시"],
    [780 + 30, "오후 1시 30분"],
    [1439, "오후 11시 59분"],
  ])("formats minute %i as %s", (minuteOfDay, expected) => {
    expect(formatClock(minuteOfDay)).toBe(expected);
  });
});

describe("buildDigestBody", () => {
  it.each([
    { dueReviews: 12, deadlineDays: [], firstClassMinute: null, expected: "오늘 복습 12문제" },
    { dueReviews: 0, deadlineDays: [2], firstClassMinute: null, expected: "오늘 마감 1개 D-2" },
    {
      dueReviews: 12,
      deadlineDays: [0],
      firstClassMinute: null,
      expected: "오늘 복습 12문제, 마감 1개 오늘",
    },
    {
      dueReviews: 12,
      deadlineDays: [],
      firstClassMinute: 0,
      expected: "오늘 복습 12문제, 첫 수업 오전 12시",
    },
    {
      dueReviews: 0,
      deadlineDays: [2, 0],
      firstClassMinute: 720,
      expected: "오늘 마감 2개, 가장 빠른 건 오늘, 첫 수업 오후 12시",
    },
    {
      dueReviews: 12,
      deadlineDays: [2, 1],
      firstClassMinute: 630,
      expected: "오늘 복습 12문제, 마감 2개, 가장 빠른 건 D-1, 첫 수업 오전 10시 30분",
    },
    { dueReviews: 0, deadlineDays: [], firstClassMinute: 540, expected: null },
    { dueReviews: 0, deadlineDays: [], firstClassMinute: null, expected: null },
  ])("builds $expected", ({ expected, ...input }) => {
    expect(buildDigestBody(input)).toBe(expected);
  });

  it("ignores deadlines outside the two-day window", () => {
    const input = { dueReviews: -1, firstClassMinute: null };
    expect(buildDigestBody({ ...input, deadlineDays: [-1, 3] })).toBeNull();
    expect(buildDigestBody({ ...input, deadlineDays: [-1, 2, 3] })).toBe("오늘 마감 1개 D-2");
  });

  it.each([
    [999, "오늘 복습 999문제"],
    [1000, "오늘 복습 999+문제"],
  ])("formats %i due reviews", (dueReviews, expected) => {
    expect(buildDigestBody({ dueReviews, deadlineDays: [], firstClassMinute: null })).toBe(
      expected,
    );
  });
});

describe("buildReviewNudgeBody", () => {
  it("stays quiet when nothing is left", () => {
    expect(buildReviewNudgeBody(0)).toBeNull();
  });
  it("gives the count and a rough time", () => {
    expect(buildReviewNudgeBody(1)).toBe("오늘 복습 1문제가 남았어요. 약 2분이면 끝나요");
    expect(buildReviewNudgeBody(1200)).toContain("999+문제");
  });
});
