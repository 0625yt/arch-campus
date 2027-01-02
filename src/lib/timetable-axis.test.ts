import { describe, expect, it } from "vitest";
import { resolveTimeAxis } from "@/lib/timetable-axis";

describe("resolveTimeAxis", () => {
  it("treats Everytime hour labels as clock hours even when the model says period", () => {
    const axis = resolveTimeAxis(["9", "10", "11", "12", "1", "2", "3", "4", "5"], "period");
    expect(axis.kind).toBe("clock");
    expect(axis.rowHours).toEqual([9, 10, 11, 12, 13, 14, 15, 16, 17]);
  });

  it("reads clock labels written with minutes or AM/PM", () => {
    expect(resolveTimeAxis(["09:00", "10:00", "11:00"]).kind).toBe("clock");
    expect(resolveTimeAxis(["오전 9시", "오전 10시"]).kind).toBe("clock");
  });

  it("keeps school period grids as periods", () => {
    expect(resolveTimeAxis(["1", "2", "3", "4", "5", "6", "7", "8", "9"]).kind).toBe("period");
    expect(resolveTimeAxis(["1교시", "2교시", "3교시"]).kind).toBe("period");
    expect(resolveTimeAxis(["0", "1", "2", "3"]).kind).toBe("period");
    expect(resolveTimeAxis(["1", "2", "13", "14"]).kind).toBe("period");
  });

  it("starts an 8 o'clock grid in the morning and a 1 o'clock clock grid in the afternoon", () => {
    expect(resolveTimeAxis(["8", "9", "10"]).rowHours).toEqual([8, 9, 10]);
    expect(resolveTimeAxis(["1:00", "2:00"]).rowHours).toEqual([13, 14]);
  });

  it("falls back to the model's kind when there are no labels", () => {
    expect(resolveTimeAxis([], "clock").kind).toBe("clock");
    expect(resolveTimeAxis(undefined, null).kind).toBe("none");
  });
});
