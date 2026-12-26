import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ARCH_TONES,
  type ArchTone,
  archButton,
  archEmpty,
  archFull,
  archMask,
  archStage,
  archTone,
  dayShadow,
  dayStone,
  pileStone,
  shelfColumns,
  stoneMask,
} from "./course-arch";

const base = { materials: 0, summarized: 0, quizzes: 0, dueCards: 0, retention: null };

describe("course arch", () => {
  it("picks the stone colour nearest to the course colour", () => {
    expect(archTone("자료구조", "#7aa6d6")).toBe("blue");
    expect(archTone("x", "#e0445e")).toBe("red");
    expect(archTone("x", "#ff0000")).toBe("red");
    expect(archTone("x", "#cca06b")).toBe("orange");
    expect(archTone("x", "#9ebbaf")).toBe("green");
    expect(archTone("x", "#b0a2c7")).toBe("purple");
    expect(archTone("x", "#808080")).toBe("blue");
  });

  it("has a pile stone for every colour and size", () => {
    for (const tone of Object.keys(ARCH_TONES) as ArchTone[])
      for (const size of ["thin", "mid", "thick"] as const)
        expect(existsSync(join("public", pileStone(tone, size)))).toBe(true);
  });

  it("has every stone of a day in every colour", () => {
    for (let count = 1; count <= 8; count++) {
      for (const small of [false, true]) {
        expect(existsSync(join("public", dayShadow(count, small)))).toBe(true);
        for (let i = 0; i < count; i++)
          for (const tone of [
            ...(Object.keys(ARCH_TONES) as ArchTone[]),
            "over",
            "over-dark",
          ] as const)
            expect(existsSync(join("public", dayStone(count, i, tone, small)))).toBe(true);
      }
    }
    expect(existsSync(join("public", dayStone(8, 7, "rest")))).toBe(true);
  });

  it("keeps its own colours", () => {
    for (const [tone, hex] of Object.entries(ARCH_TONES)) expect(archTone("x", hex)).toBe(tone);
  });

  it("places one stone per finished step", () => {
    expect(archStage("c", base)).toBe(0);
    expect(archStage("c", { ...base, materials: 2 })).toBe(1);
    expect(archStage("c", { ...base, materials: 2, summarized: 2 })).toBe(2);
    expect(archStage("c", { ...base, materials: 2, summarized: 2, quizzes: 1, dueCards: 3 })).toBe(
      3,
    );
    expect(archStage("c", { ...base, materials: 2, summarized: 2, quizzes: 1 })).toBe(4);
  });

  it("has a picture for every colour, place and theme", () => {
    for (const small of [false, true]) {
      const files = [
        archEmpty("light", small),
        archEmpty("dark", small),
        ...([1, 2, 3] as const).map((n) => archMask(n, small)),
        ...([1, 2, 3, 4] as const).map((n) => stoneMask(n, small)),
        ...(Object.keys(ARCH_TONES) as ArchTone[]).flatMap((tone) => [
          archFull(tone, small),
          archFull(tone, small, true),
        ]),
      ];
      for (const path of files)
        expect(existsSync(join(process.cwd(), "public", path)), path).toBe(true);
    }
  });

  it("keeps button text readable on every colour", () => {
    const light = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => {
        const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    for (const tone of Object.keys(ARCH_TONES) as ArchTone[]) {
      const { "--fill": fill, "--ink": ink } = archButton(tone);
      const [a, b] = [light(fill), light(ink)].sort((x, y) => y - x);
      expect((a + 0.05) / (b + 0.05), tone).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("fills shelf rows evenly", () => {
    expect([1, 4, 5, 6, 7, 8, 11].map((n) => shelfColumns(n))).toEqual([1, 4, 5, 3, 4, 4, 4]);
    expect(shelfColumns(0)).toBe(0);
  });
});
