import { describe, expect, it } from "vitest";
import { leadingWords, splitBalancedWords } from "./format-event";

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

describe("leadingWords", () => {
  it("keeps the whole title when it fits three lines", () => {
    expect(leadingWords("조별 발표 자료", 4)).toBe("조별 발표 자료");
  });
  it("ends on a whole word, with no ellipsis", () => {
    expect(leadingWords("인공지능과 미래사회의 윤리적 쟁점 세미나", 8)).toBe(
      "인공지능과 미래사회의 윤리적 쟁점",
    );
  });
  it("never returns an empty title", () => {
    expect(leadingWords("미디어커뮤니케이션의이해와실제", 4)).toBe(
      "미디어커뮤니케이션의이해와실제",
    );
  });
});
