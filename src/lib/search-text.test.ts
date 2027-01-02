import { describe, expect, it } from "vitest";
import { searchText } from "./search-text";

describe("searchText", () => {
  it("matches a decomposed (NFD) title against a typed (NFC) query", () => {
    const title = "AIoT프밍_02_하드웨어 기본 계측".normalize("NFD");
    expect(title.includes("하드웨어")).toBe(false);
    expect(searchText(title).includes(searchText(" 하드웨어 "))).toBe(true);
  });

  it("ignores letter case", () => {
    expect(searchText("AIoT 실습")).toBe(searchText("aiot 실습"));
  });
});
