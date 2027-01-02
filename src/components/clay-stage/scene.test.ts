import { describe, expect, it } from "vitest";
import { shelfScene, spaceOut, towerHeight, towerView } from "./scene";

describe("names beside the blocks", () => {
  it("keeps them apart and inside the box", () => {
    const tops = spaceOut([10, 12, 14, 200], 40, 0, 300);
    for (let i = 1; i < tops.length; i++)
      expect(tops[i] - tops[i - 1]).toBeGreaterThanOrEqual(39.9);
    expect(tops[0]).toBeGreaterThanOrEqual(0);
    expect(tops[3]).toBeLessThanOrEqual(300);
  });
  it("leaves names alone that already have room", () => {
    expect(spaceOut([10, 100, 190], 40, 0, 300)).toEqual([10, 100, 190]);
  });
});

describe("the camera", () => {
  it("steps back for a taller tower", () => {
    const view = (count: number) =>
      towerView(Array.from({ length: count }, (_, i) => ({ id: String(i), h: 1 }))).tall;
    expect(view(6)).toBeGreaterThan(view(2));
    expect(towerHeight([])).toBe(0);
  });
});

describe("the shelf of courses", () => {
  it("has a place of its own for every course", () => {
    const items = Array.from({ length: 7 }, (_, i) => ({
      id: String(i),
      blocks: [{ id: `${i}/0`, h: 0.5 }],
    }));
    const { towers } = shelfScene(items);
    expect(new Set(towers.map(({ x, z }) => `${x},${z}`)).size).toBe(7);
  });
});
