import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_PAL,
  earnedRewards,
  PAL_FACES,
  PAL_HATS,
  PAL_ITEMS,
  PAL_SHAPES,
  PAL_TONES,
  palLayers,
  palMood,
  parsePal,
  reviewStreak,
  wearable,
} from "./pal";

describe("parsePal", () => {
  it("keeps known values and falls back on anything else", () => {
    expect(
      parsePal({
        shape: "tall",
        tone: "pink",
        face: "wink",
        hat: "cap",
        item: "coffee",
        auto: false,
      }),
    ).toEqual({
      shape: "tall",
      tone: "pink",
      face: "wink",
      hat: "cap",
      item: "coffee",
      auto: false,
    });
    expect(parsePal({ shape: "constructor", tone: 3, hat: "<b>", auto: "yes" })).toEqual(
      DEFAULT_PAL,
    );
    expect(parsePal(null)).toEqual(DEFAULT_PAL);
    expect(parsePal("key")).toEqual(DEFAULT_PAL);
  });
});

describe("rewards", () => {
  const none = { recordings: 0, finishedArches: 0, reviewStreak: 0, pastDeadlines: 0 };
  it("earns each reward at its threshold", () => {
    expect([...earnedRewards(none)]).toEqual([]);
    expect(
      [
        ...earnedRewards({ recordings: 3, finishedArches: 1, reviewStreak: 7, pastDeadlines: 3 }),
      ].sort(),
    ).toEqual(["books", "cap", "coffee", "phones"]);
    expect([
      ...earnedRewards({ ...none, recordings: 2, reviewStreak: 6, pastDeadlines: 2 }),
    ]).toEqual([]);
  });
  it("takes off what is not earned and keeps free parts", () => {
    const pal = { ...DEFAULT_PAL, hat: "cap" as const, item: "books" as const };
    expect(wearable(pal, new Set())).toMatchObject({ hat: "none", item: "none" });
    expect(wearable(pal, new Set(["cap", "books"]))).toMatchObject({ hat: "cap", item: "books" });
    expect(wearable({ ...DEFAULT_PAL, hat: "ribbon" }, new Set())).toMatchObject({ hat: "ribbon" });
  });
});

describe("palMood", () => {
  const pal = { ...DEFAULT_PAL, face: "wink" as const };
  const day = { hour: 14, deadlineSoon: false, doneToday: false };
  it("uses the chosen face when auto is off or the day is unknown", () => {
    expect(palMood({ ...pal, auto: false }, { ...day, hour: 2 })).toBe("wink");
    expect(palMood(pal, null)).toBe("wink");
  });
  it("lets late night, then a near deadline, then a finished day pick the face", () => {
    expect(palMood(pal, { hour: 2, deadlineSoon: true, doneToday: true })).toBe("sleepy");
    expect(palMood(pal, { ...day, deadlineSoon: true, doneToday: true })).toBe("round");
    expect(palMood(pal, { ...day, doneToday: true })).toBe("smile");
    expect(palMood(pal, day)).toBe("wink");
  });
});

describe("reviewStreak", () => {
  it("counts back from today, or from yesterday when today has none yet", () => {
    const days = new Set(["2026-12-25", "2026-12-26", "2026-12-27"]);
    expect(reviewStreak(days, "2026-12-27")).toBe(3);
    expect(reviewStreak(days, "2026-12-28")).toBe(3);
    expect(reviewStreak(days, "2026-12-29")).toBe(0);
    expect(reviewStreak(new Set(["2026-12-31", "2027-01-01"]), "2027-01-01")).toBe(2);
  });
});

describe("pictures", () => {
  it("has every layer the page can ask for", () => {
    const files = new Set(readdirSync("public/pal"));
    for (const shape of Object.keys(PAL_SHAPES) as (keyof typeof PAL_SHAPES)[]) {
      for (const tone of Object.keys(PAL_TONES) as (keyof typeof PAL_TONES)[]) {
        for (const face of Object.keys(PAL_FACES) as (keyof typeof PAL_FACES)[]) {
          for (const hat of Object.keys(PAL_HATS) as (keyof typeof PAL_HATS)[]) {
            for (const item of Object.keys(PAL_ITEMS) as (keyof typeof PAL_ITEMS)[]) {
              const pal = { shape, tone, face, hat, item, auto: false };
              for (const small of [false, true])
                for (const path of palLayers(pal, face, small))
                  expect(files).toContain(path.slice(5));
            }
          }
        }
      }
    }
  });
});
