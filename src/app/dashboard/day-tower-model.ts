import {
  type ClayBlock,
  type ClayScene,
  type ClayTower,
  towerHeight,
  towerView,
} from "@/components/clay-stage/scene";
import { type Day, nextPlan, type Plan, type Stone, stonesOf } from "./day-arch-model";
import { MIN_GAP_MIN } from "./home-model";

export const REST = "rest";
/** How much paler a finished plan is. */
const OVER = 0.5;
/** Free time is only drawn while the day still has room for it. */
const MOST_WITH_GAPS = 7;
/** A taller day is pressed together, so every block stays large enough to read beside. */
const TALLEST_DAY = 5.4;
const TALLEST_IN_WEEK = 3.9;
const THINNEST = 0.3;

/** One block of the day from the top down: the morning is above the evening, as in a calendar. */
export type DayPart =
  | { key: string; stone: Stone; gap?: undefined }
  | { key: string; stone?: undefined; gap: { start: number; end: number } };

export function dayParts(day: Day, held?: string | null): DayPart[] {
  const stones = stonesOf(day, held);
  const parts: DayPart[] = [];
  let free: number | null = null;
  for (const stone of stones) {
    const { plan } = stone;
    if (plan && !plan.allDay) {
      if (free !== null && plan.start - free >= MIN_GAP_MIN)
        parts.push({ key: `gap-${free}`, gap: { start: free, end: plan.start } });
      free = Math.max(free ?? 0, plan.end, plan.start);
    }
    parts.push({ key: plan?.key ?? REST, stone });
  }
  return parts.length > MOST_WITH_GAPS ? parts.filter((part) => part.stone) : parts;
}

const within = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** As thick as it is long, within what still looks like a slab. */
function thickness(plan: Plan | undefined): number {
  if (!plan) return 0.5;
  if (plan.allDay || plan.due) return 0.42;
  return within((plan.end - plan.start || 60) * 0.0078, 0.45, 1.35);
}

const blockId = (day: Day, key: string) => `${day.key}/${key}`;
export const keyOfBlock = (id: string) => id.slice(id.indexOf("/") + 1);
export const dayOfBlock = (id: string) => id.split("/")[0];

function press(blocks: ClayBlock[], tallest: number): ClayBlock[] {
  const high = towerHeight(blocks);
  if (high <= tallest) return blocks;
  return blocks.map((block) => ({
    ...block,
    h: Math.max(THINNEST, (block.h * tallest) / high),
  }));
}

function dayBlocks(
  day: Day,
  parts: DayPart[],
  minute: number | null,
  picked: string | null,
): ClayBlock[] {
  if (!parts.length) return [{ id: blockId(day, "empty"), h: 1 }];
  return parts.toReversed().map(({ key, stone, gap }) => {
    const id = blockId(day, key);
    if (gap) return { id, h: within((gap.end - gap.start) * 0.0055, 0.3, 0.8) };
    const { plan } = stone;
    return {
      id,
      h: thickness(plan),
      tone: plan?.tone ?? "blue",
      soft: !plan || plan.past ? OVER : 0,
      on: key === picked,
      passed:
        plan?.current && minute !== null && plan.end > plan.start
          ? within((minute - plan.start) / (plan.end - plan.start), 0, 1)
          : undefined,
    };
  });
}

/** One day as a tower, its names on the right. */
export function dayScene(
  day: Day,
  parts: DayPart[],
  minute: number | null,
  picked: string | null,
): ClayScene {
  const blocks = press(dayBlocks(day, parts, minute, picked), TALLEST_DAY);
  return {
    towers: [{ id: day.key, blocks }],
    view: towerView(blocks, { sx: parts.length ? 0.31 : 0.5 }),
  };
}

/** Seven towers: how full each day is, before any name is read. */
export function weekScene(week: Day[], minute: number): ClayScene {
  const towers = week.map((day, index): ClayTower => {
    const parts = stonesOf(day).map((stone) => ({ key: stone.plan?.key ?? REST, stone }));
    const next = day.isToday ? nextPlan(day) : null;
    const blocks = dayBlocks(day, parts, day.isToday ? minute : null, null);
    return {
      id: day.key,
      x: (index - 3) * 2.35,
      z: index % 2 ? -2.2 : 1.4,
      blocks: press(blocks, TALLEST_IN_WEEK).map((block) => ({
        ...block,
        h: day.plans.length ? block.h : 0.5,
        on: false,
        // What is over goes pale; the plan that counts now keeps its full colour.
        soft: next && keyOfBlock(block.id) === next.key ? 0 : block.soft,
      })),
    };
  });
  const tallest = Math.max(...towers.map((tower) => towerHeight(tower.blocks ?? [])));
  return {
    towers,
    view: { tall: tallest + 4, wide: 18.6, y: tallest * 0.42, elevation: 0.44 },
  };
}
