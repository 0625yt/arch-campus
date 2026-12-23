import { describe, expect, it } from "vitest";
import { buildHighlights, spokenLength } from "./lecture-highlights";

const transcript = Array.from({ length: 60 }, (_, i) => ({ start: i * 10, text: `문장 ${i}` }));
const point = (at: number) => ({ at, point: `p${at}`, quote: `q${at}`, reason: "exam" as const });
const base = { transcript, durationSeconds: 600, emphasis: [], bookmarks: [] };

describe("buildHighlights", () => {
  it("starts at the sentence and lasts at least 20 seconds", () => {
    const [item] = buildHighlights({ ...base, emphasis: [point(104)] });
    expect(item).toMatchObject({ start: 100, end: 120, points: [{ point: "p104" }] });
  });
  it("steps back for a mark pressed after the sentence", () => {
    const [item] = buildHighlights({
      ...base,
      bookmarks: [{ at: 205, kind: "important", note: "" }],
    });
    expect(item).toMatchObject({
      start: 190,
      points: [{ point: "문장 20", quote: null, reason: "bookmark" }],
    });
  });
  it("ends a stretch where the next begins and keeps every point", () => {
    const items = buildHighlights({ ...base, emphasis: [point(100), point(105), point(110)] });
    expect(items.map(({ start, end }) => [start, end])).toEqual([
      [100, 110],
      [110, 130],
    ]);
    expect(items.flatMap((item) => item.points.map((p) => p.point))).toEqual([
      "p100",
      "p105",
      "p110",
    ]);
  });
  it("shows a mark once when the notes already explain it", () => {
    const items = buildHighlights({
      ...base,
      emphasis: [{ ...point(112), reason: "bookmark" }],
      bookmarks: [{ at: 112, kind: "important", note: "" }],
    });
    expect(items.flatMap((item) => item.points)).toHaveLength(1);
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
