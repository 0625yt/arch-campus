import { describe, expect, it } from "vitest";
import { splitBalancedWords } from "./format-event";

describe("splitBalancedWords", () => {
  it("offers a break in the middle of long words only", () => {
    expect(splitBalancedWords("데이터베이스")).toBe("데이터\u200b베이스");
    expect(splitBalancedWords("운영체제 중간고사")).toBe("운영체제 중간고사");
  });
  it("never splits a joined emoji", () => {
    const family = "👨‍👩‍👧‍👦";
    expect(splitBalancedWords(family)).toBe(family);
    expect(splitBalancedWords(`${family}가족모임날`)).not.toContain("\u200d\u200b");
  });
});
