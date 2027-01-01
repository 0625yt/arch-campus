import { describe, expect, it } from "vitest";
import { stackBlocks } from "@/components/clay-stage/stack";
import type { EventView } from "@/lib/data/events";
import { buildWeek, type Day } from "./day-model";
import { dayOfBlock, dayParts, dayScene, keyOfBlock, weekScene } from "./day-tower-model";

const NOW = new Date("2026-12-09T14:00:00+09:00");
const at = (time: string) => new Date(`2026-12-09T${time}:00+09:00`).toISOString();

function event(id: string, from: string, to: string): EventView {
  return {
    id,
    title: id,
    kind: "etc",
    startsAt: at(from),
    endsAt: at(to),
    allDay: false,
    color: null,
    courseName: null,
    courseColor: null,
  } as EventView;
}
const week = (events: EventView[]) => buildWeek([], events, NOW);
const wednesday = (events: EventView[]) => week(events).find((day) => day.isToday) as Day;

describe("a day as a tower", () => {
  const day = wednesday([event("아침", "09:00", "10:00"), event("오후", "13:30", "15:00")]);
  const parts = dayParts(day);

  it("keeps free time between two plans as clear glass", () => {
    expect(parts.map((part) => (part.gap ? "gap" : part.stone.plan?.name))).toEqual([
      "아침",
      "gap",
      "오후",
    ]);
  });

  it("puts the morning on top, pales what is over and marks how far the current plan is", () => {
    const blocks = dayScene(day, parts, 14 * 60, parts[2].key).towers[0].blocks ?? [];
    expect(blocks).toHaveLength(3);
    expect(keyOfBlock(blocks[2].id)).toBe(parts[0].key);
    expect(blocks[2].soft).toBeGreaterThan(0);
    expect(blocks[1].tone).toBeUndefined();
    expect(blocks[0]).toMatchObject({ on: true, soft: 0 });
    expect(blocks[0].passed).toBeCloseTo(1 / 3);
  });

  it("keeps a full day low enough to see whole, without its free time", () => {
    const busy = wednesday(
      Array.from({ length: 11 }, (_, i) =>
        event(
          `일정${i}`,
          `${String(9 + i).padStart(2, "0")}:00`,
          `${String(9 + i).padStart(2, "0")}:40`,
        ),
      ),
    );
    const full = dayParts(busy);
    expect(full).toHaveLength(8);
    expect(full.every((part) => part.stone)).toBe(true);
    const blocks = dayScene(busy, full, null, null).towers[0].blocks ?? [];
    for (const block of blocks) expect(block.h).toBeGreaterThanOrEqual(0.3);
  });

  it("shows an empty day as one clear block", () => {
    const blocks = dayScene(wednesday([]), [], null, null).towers[0].blocks ?? [];
    expect(blocks).toHaveLength(1);
    expect(blocks[0].tone).toBeUndefined();
  });

  it("gives the week a tower for each day, known by its date", () => {
    const { towers } = weekScene(week([event("수업", "09:00", "10:00")]), 14 * 60);
    expect(towers).toHaveLength(7);
    for (const tower of towers)
      for (const block of tower.blocks ?? []) expect(dayOfBlock(block.id)).toBe(tower.id);
  });
});

describe("a course as a tower", () => {
  const fills = (stage: 0 | 2 | 4 | "due") => stackBlocks("c", "blue", stage).map((b) => b.fill);
  it("fills from the floor up, one block for each finished step", () => {
    expect(fills(0)).toEqual([0, 0, 0, 0]);
    expect(fills(2)).toEqual([1, 1, 0, 0]);
    expect(fills(4)).toEqual([1, 1, 1, 1]);
  });
  it("fades the top one when a review is due", () => {
    expect(fills("due").slice(0, 3)).toEqual([1, 1, 1]);
    expect(fills("due")[3]).toBeLessThan(1);
  });
});
