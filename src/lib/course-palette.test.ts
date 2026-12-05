import { describe, expect, it } from "vitest";
import {
  courseHex,
  courseScheduleBackground,
  hexPastel,
  hexPastelBorder,
  hexPastelInk,
} from "./course-palette";

function lightness(hsl: string): number {
  const match = /hsl\(\d+ \d+% (\d+)%/.exec(hsl);
  if (!match) throw new Error(`not an hsl color: ${hsl}`);
  return Number(match[1]);
}

describe("pastel tones", () => {
  it("keeps vivid and muted inputs on the same light pastel level", () => {
    for (const hex of ["#e0445e", "#cca06b", "#7fb38c", "#7aa6d6", "#a08bc4"]) {
      expect(lightness(hexPastel(hex))).toBeGreaterThanOrEqual(92);
    }
  });

  it("uses a lighter level for faint surfaces", () => {
    expect(lightness(hexPastel("#7aa6d6", 96))).toBeGreaterThan(lightness(hexPastel("#7aa6d6")));
  });

  it("keeps grey inputs grey", () => {
    expect(hexPastel("#808080")).toMatch(/^hsl\(\d+ 8% /);
  });

  it("gives a deep ink and a soft border in the same hue", () => {
    expect(lightness(hexPastelInk("#e0445e"))).toBeLessThan(30);
    expect(hexPastelBorder("#e0445e")).toMatch(/^hsl\(350 /);
  });

  it("returns a pastel light fill and a tonal dark fill for course cells", () => {
    expect(courseScheduleBackground("자료구조", "#7aa6d6", false)).toMatch(/^hsl\(/);
    expect(courseScheduleBackground("자료구조", "#7aa6d6", true)).toMatch(/^rgb\(/);
  });

  it("resolves course colors to hex", () => {
    expect(courseHex("자료구조", "#7aa6d6")).toBe("#7aa6d6");
    expect(courseHex("자료구조", null)).toMatch(/^#[0-9a-f]{6}$/);
  });
});
