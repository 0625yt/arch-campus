import { describe, expect, it } from "vitest";
import { pressDepth, releaseKeyframes, routeDirection } from "./soft-motion";

describe("pressDepth", () => {
  it("sinks wide rows by about the same pixels as short buttons", () => {
    const button = pressDepth(120, 44);
    const row = pressDepth(360, 72);
    expect((1 - button.x) * 120).toBeCloseTo((1 - row.x) * 360, 5);
  });

  it("caps the squeeze on small icons", () => {
    expect(pressDepth(20, 20)).toEqual({ x: 0.92, y: 0.9 });
    expect(pressDepth(0, 0)).toEqual({ x: 0.92, y: 0.9 });
  });
});

describe("releaseKeyframes", () => {
  it("starts where the finger left it and settles at rest", () => {
    const frames = releaseKeyframes("0.97 0.95", 120, 44);
    expect(frames[0].scale).toBe("0.97 0.95");
    expect(frames.at(-1)?.scale).toBe("1 1");
  });
});

describe("routeDirection", () => {
  it.each([
    ["/dashboard", "/dashboard/study", 1],
    ["/dashboard/tools", "/dashboard/calendar", -1],
    ["/dashboard/study", "/dashboard/study/c1", 1],
    ["/dashboard/study/c1/m1", "/dashboard/study/c1", -1],
    ["/dashboard", "/dashboard/grades", 1],
    ["/dashboard/study/c1", "/dashboard/quiz/q1", 0],
  ])("%s to %s is %i", (from, to, expected) => {
    expect(routeDirection(from, to)).toBe(expected);
  });
});
