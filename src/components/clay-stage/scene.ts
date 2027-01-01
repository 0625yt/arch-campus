import type { ArchTone } from "@/lib/course-arch";

/** One slab of clay. Heights are in scene units: a block is 2.3 wide. */
export interface ClayBlock {
  id: string;
  h: number;
  /** Left out, the block is clear glass: time or work that is still open. */
  tone?: ArchTone;
  /** How much of the glass the clay fills, 0 to 1. */
  fill?: number;
  /** The one that is picked: it swells and its neighbours make room. */
  on?: boolean;
  /** Finished or not in question: the same colour, this much paler (0 to 1). */
  soft?: number;
  /** The share that has already passed, drawn in a deeper colour. */
  passed?: number;
}

/** [height, size, x, y, z, turn, tilt, white] */
export type ClayPiece = [
  h: number,
  size: number,
  x: number,
  y: number,
  z: number,
  turn?: number,
  tilt?: number,
  white?: boolean,
];

export interface ClayTower {
  id: string;
  x?: number;
  z?: number;
  turn?: number;
  /** Bottom first. */
  blocks?: ClayBlock[];
  /** A small sculpture instead of a tower; it is picked as a whole, by the tower's id. */
  pieces?: ClayPiece[];
  tone?: ArchTone;
  on?: boolean;
}

/** What has to fit in the picture, and where the camera stands. */
export interface ClayView {
  tall: number;
  wide: number;
  /** Height the camera looks at. */
  y: number;
  /** How far the camera looks down, in radians. */
  elevation: number;
  /** Where the middle of the scene sits across the picture, 0 to 1. */
  sx?: number;
}

export interface ClayScene {
  towers: ClayTower[];
  view: ClayView;
}

export const GAP = 0.05;
/** Room a picked block takes on each side. */
export const SPREAD = 0.1;

/** Total height of a tower with nothing picked. */
export function towerHeight(blocks: ClayBlock[]): number {
  return blocks.reduce((sum, block) => sum + block.h, 0) + Math.max(0, blocks.length - 1) * GAP;
}

/** The camera for one tower with its names on the right. */
export function towerView(blocks: ClayBlock[], { wide = 6.2, sx = 0.335 } = {}): ClayView {
  const high = towerHeight(blocks);
  return { tall: Math.max(4.6, high * 1.02 + 2), wide, y: high / 2, elevation: 0.33, sx };
}

const PER_ROW = 5;
const STEP = 2.75;
const ROW_DEPTH = 7.4;

/** Any number of small towers, five to a row, every second one a step back. */
export function shelfScene(items: Array<ClayTower & { blocks: ClayBlock[] }>): ClayScene {
  const rows = Math.max(1, Math.ceil(items.length / PER_ROW));
  const per = Math.ceil(items.length / rows);
  const tallest = Math.max(0, ...items.map((item) => towerHeight(item.blocks)));
  const towers = items.map((item, index) => {
    const row = Math.floor(index / per);
    const inRow = Math.min(per, items.length - row * per);
    const column = index % per;
    // With more rows, each row stands straight so no tower covers the name behind it.
    const zigzag = inRow < 3 || rows > 1 ? 0 : column % 2 ? -2 : 1.6;
    return {
      ...item,
      x: (column - (inRow - 1) / 2) * STEP,
      z: zigzag + (row - (rows - 1) / 2) * ROW_DEPTH,
    };
  });
  return {
    towers,
    view: {
      tall: tallest + 4 + (rows - 1) * 5.4,
      wide: Math.max(6.4, per * STEP + 1.9),
      y: tallest * (rows > 1 ? 0.5 : 0.62),
      elevation: rows > 1 ? 0.72 : 0.48,
    },
  };
}

/**
 * Moves names that would overlap apart while keeping them near their blocks: the average of
 * pushing everything down and pushing everything up, which keeps the gaps of both.
 */
export function spaceOut(tops: number[], gap: number, low = 0, high = Infinity): number[] {
  const order = tops.map((_, i) => i).sort((a, b) => tops[a] - tops[b]);
  const sorted = order.map((i) => tops[i]);
  const down = [...sorted];
  for (let n = 1; n < down.length; n++) down[n] = Math.max(down[n], down[n - 1] + gap);
  const up = [...sorted];
  for (let n = up.length - 2; n >= 0; n--) up[n] = Math.min(up[n], up[n + 1] - gap);
  const middle = down.map((value, n) => (value + up[n]) / 2);
  const shift =
    middle[0] < low
      ? low - middle[0]
      : Math.min(0, Math.max(low - middle[0], high - middle[middle.length - 1]));
  const out = [...tops];
  order.forEach((i, n) => {
    out[i] = middle[n] + shift;
  });
  return out;
}
