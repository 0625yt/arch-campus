import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_PAL,
  PAL_FACE_KEYS,
  PAL_KEYS,
  PAL_TONE_KEYS,
  type PalDay,
  palFace,
  palIcon,
  palKey,
  palStill,
  parsePal,
} from "./pal";

describe("parsePal", () => {
  it("keeps known values and falls back on anything else", () => {
    expect(parsePal({ form: "star", tone: "pink", face: "wink", auto: false })).toEqual({
      tone: "pink",
      face: "wink",
      auto: false,
    });
    expect(parsePal({ tone: "toString", face: 3, auto: "no", extra: 1 })).toEqual(DEFAULT_PAL);
    for (const value of [null, undefined, "arch", 4, []])
      expect(parsePal(value)).toEqual(DEFAULT_PAL);
  });
  it("reads every face, so the account button can look startled too", () => {
    for (const face of PAL_FACE_KEYS) expect(parsePal({ face }).face).toBe(face);
  });
});

describe("palFace", () => {
  const day: PalDay = { face: "wow", line: "" };
  it("follows the day only when the student wants it to", () => {
    expect(palFace(DEFAULT_PAL, day)).toBe("wow");
    expect(palFace({ ...DEFAULT_PAL, auto: false }, day)).toBe("half");
    expect(palFace({ ...DEFAULT_PAL, face: "teary" }, null)).toBe("teary");
  });
});

it("has a still picture for every face and tone", () => {
  for (const face of PAL_FACE_KEYS)
    for (const tone of PAL_TONE_KEYS)
      for (const small of [false, true])
        expect(existsSync(`public${palStill(face, tone, small)}`), `${face} ${tone}`).toBe(true);
});

it("has an app icon for every pal a student can make", () => {
  expect(PAL_KEYS).toHaveLength(48);
  for (const key of PAL_KEYS)
    for (const size of [180, 512] as const)
      expect(existsSync(`public${palIcon(key, size)}`), key).toBe(true);
  expect(palKey({ tone: "pink", face: "wow" })).toBe("half-pink");
});
