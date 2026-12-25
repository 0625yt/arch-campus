import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ARCH_TONES,
  type ArchStage,
  type ArchTone,
  archImage,
  archStage,
  archTone,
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

  it("has a picture for every colour, stage and theme", () => {
    for (const tone of Object.keys(ARCH_TONES) as ArchTone[])
      for (const stage of [0, 1, 2, 3, 4] as ArchStage[])
        for (const theme of ["light", "dark"] as const)
          for (const small of [false, true])
            expect(
              existsSync(join(process.cwd(), "public", archImage(tone, stage, theme, small))),
            ).toBe(true);
  });
});
