import { describe, expect, it } from "vitest";
import { buildHighlights, spokenLength } from "./lecture-highlights";

const transcript = Array.from({ length: 60 }, (_, i) => ({ start: i * 10, text: `문장 ${i}` }));
const point = (at: number) => ({ at, point: `p${at}`, quote: `q${at}`, reason: "exam" as const });
const base = { transcript, durationSeconds: 600, emphasis: [], bookmarks: [] };

describe("buildHighlights", () => {
  it("starts at the sentence and lasts at least 20 seconds", () => {
    const [item] = buildHighlights({ ...base, emphasis: [point(104)] });
    expect(item).toMatchObject({ start: 100, end: 120, point: "p104" });
  });
  it("steps back for a mark pressed after the sentence", () => {
    const [item] = buildHighlights({
      ...base,
      bookmarks: [{ at: 205, kind: "important", note: "" }],
    });
    expect(item).toMatchObject({ start: 190, point: "문장 20", quote: null, reason: "bookmark" });
  });
  it("joins overlapping stretches and keeps the professor's point", () => {
    const items = buildHighlights({
      ...base,
      emphasis: [point(110)],
      bookmarks: [{ at: 115, kind: "important", note: "" }],
    });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ start: 100, end: 130, point: "p110", reason: "exam" });
  });
  it("never runs past the recording and handles an empty lecture", () => {
    expect(buildHighlights({ ...base, emphasis: [point(595)] })[0].end).toBe(600);
    expect(buildHighlights({ ...base, transcript: [] })).toEqual([]);
  });
});

describe("spokenLength", () => {
  it("reads naturally", () => {
    expect(spokenLength(45)).toBe("45초");
    expect(spokenLength(150)).toBe("2분 30초");
    expect(spokenLength(180)).toBe("3분");
    expect(spokenLength(1830)).toBe("31분");
  });
});
