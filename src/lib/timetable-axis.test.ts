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

  it("lets the model decide bare numbers that neither wrap nor say 교시", () => {
    expect(resolveTimeAxis(["7", "8", "9", "10", "11"], "period").kind).toBe("period");
    expect(resolveTimeAxis(["9", "10", "11", "12"], "clock").rowHours).toEqual([9, 10, 11, 12]);
    expect(resolveTimeAxis(["9", "10", "11", "12"]).kind).toBe("clock");
  });

  it("falls back to the model's kind when there are no labels", () => {
    expect(resolveTimeAxis([], "clock").kind).toBe("clock");
    expect(resolveTimeAxis(undefined, null).kind).toBe("none");
  });

  it("takes the hour from a written clock, not from a row number beside it", () => {
    const axis = resolveTimeAxis(["1 09:00", "2 10:00", "3 11:00"]);
    expect(axis.kind).toBe("clock");
    expect(axis.rowHours).toEqual([9, 10, 11]);
    expect(resolveTimeAxis(["9시", "10시", "11시"]).rowHours).toEqual([9, 10, 11]);
    expect(resolveTimeAxis(["13:00", "14:00"]).rowHours).toEqual([13, 14]);
  });

  it("does not map rows that start off the hour", () => {
    const axis = resolveTimeAxis(["09:30", "10:30", "11:30"]);
    expect(axis.kind).toBe("clock");
    expect(axis.rowHours).toEqual([]);
  });

  it("follows a written 오전/오후 on the first label", () => {
    expect(resolveTimeAxis(["오후 7시", "오후 8시", "오후 9시"]).rowHours).toEqual([19, 20, 21]);
    expect(resolveTimeAxis(["오전 6시", "오전 7시"]).rowHours).toEqual([6, 7]);
    expect(resolveTimeAxis(["PM 1", "PM 2"]).rowHours).toEqual([13, 14]);
  });
});
