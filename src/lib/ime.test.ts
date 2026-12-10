import { describe, expect, it } from "vitest";
import { isImeComposing } from "./ime";

describe("isImeComposing", () => {
  it("treats a plain Enter as a real key press", () => {
    expect(isImeComposing({ isComposing: false, keyCode: 13 })).toBe(false);
  });

  it("detects composition reported by isComposing", () => {
    expect(isImeComposing({ isComposing: true, keyCode: 13 })).toBe(true);
  });

  it("detects Safari's confirming Enter that only carries keyCode 229", () => {
    expect(isImeComposing({ isComposing: false, keyCode: 229 })).toBe(true);
  });
});
