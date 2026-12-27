import { describe, expect, it } from "vitest";
import { particle } from "./particle";

describe("particle", () => {
  it.each([
    ["팀플 회의", "를"],
    ["중간 시험", "을"],
    ["시험 ", "을"],
    ["report", "를"],
    ["퀴즈 (2)", "를"],
    ["", "를"],
  ])("%s", (word, expected) => {
    expect(particle(word, "을", "를")).toBe(expected);
  });
});
