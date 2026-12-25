import { describe, expect, it } from "vitest";
import { PRESS, releaseMotion, routeDirection } from "./soft-motion";

describe("releaseMotion", () => {
  it("holds a quick tap long enough to be seen, then eases back to rest", () => {
    const { frames, duration } = releaseMotion(20);
    expect(duration).toBe(PRESS.releaseMs + PRESS.holdMs - 20);
    expect(frames[1]).toMatchObject({ scale: "0.97", offset: 80 / duration });
    expect(frames.at(-1)).toMatchObject({ scale: "1", opacity: 1 });
  });

  it("lets go at once after a long press", () => {
    expect(releaseMotion(900).duration).toBe(PRESS.releaseMs);
    expect(releaseMotion(900).frames[1].offset).toBe(0);
  });

  it("never passes the resting size", () => {
    for (const frame of releaseMotion(0).frames) expect(Number(frame.scale)).toBeLessThanOrEqual(1);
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
