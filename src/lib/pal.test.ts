import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_PAL,
  PAL_FORM_KEYS,
  PAL_TONE_KEYS,
  type PalDay,
  palForm,
  palStill,
  parsePal,
} from "./pal";

describe("parsePal", () => {
  it("keeps known values and falls back on anything else", () => {
    expect(parsePal({ form: "star", tone: "mint", face: "wink", auto: false })).toEqual({
      form: "star",
      tone: "mint",
      face: "wink",
      auto: false,
    });
    expect(parsePal({ form: "toString", tone: 3, face: "angry", auto: "no", extra: 1 })).toEqual(
      DEFAULT_PAL,
    );
    for (const value of [null, undefined, "arch", 4, []])
      expect(parsePal(value)).toEqual(DEFAULT_PAL);
  });
});

describe("palForm", () => {
  const day: PalDay = { form: "clock", line: "" };
  it("follows the day only when the student wants it to", () => {
    expect(palForm(DEFAULT_PAL, day)).toBe("clock");
    expect(palForm({ ...DEFAULT_PAL, auto: false }, day)).toBe("arch");
    expect(palForm({ ...DEFAULT_PAL, form: "cloud" }, null)).toBe("cloud");
  });
});

it("has a still picture for every form and tone", () => {
  for (const form of PAL_FORM_KEYS)
    for (const tone of PAL_TONE_KEYS)
      for (const small of [false, true])
        expect(existsSync(`public${palStill(form, tone, small)}`), `${form} ${tone}`).toBe(true);
});
