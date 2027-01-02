import { describe, expect, it } from "vitest";
import { sortByTitle } from "./sort-materials";

describe("sortByTitle", () => {
  it("orders files by their number, not by upload order or digit by digit", () => {
    const titles = ["10. 정리", "08. 힙", "2. 배열", "07. 트리"].map((title) => ({ title }));
    expect(sortByTitle(titles).map((item) => item.title)).toEqual([
      "2. 배열",
      "07. 트리",
      "08. 힙",
      "10. 정리",
    ]);
  });
});
