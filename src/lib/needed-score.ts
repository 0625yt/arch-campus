export interface ScoreRow {
  name: string;
  /** Percent of the final total. */
  weight: number | null;
  /** 0-100, or null while the item is still ahead. */
  score: number | null;
}

export type NeededScore =
  | { kind: "needs-input"; which: "weights" | "missing-weight" | "target" | "out-of-range" }
  | { kind: "weights"; sum: number; difference: number }
  | { kind: "final"; total: number; met: boolean }
  | { kind: "reached" }
  | { kind: "impossible"; best: number }
  | { kind: "needed"; score: number; names: string[] };

// Absorbs float noise such as 81.1000001 without swallowing a real difference.
const EPSILON = 1e-5;
const floor1 = (value: number) => Math.floor(value * 10 + EPSILON) / 10;
const ceil1 = (value: number) => Math.ceil(value * 10 - EPSILON) / 10;
const round2 = (value: number) => Math.round(value * 100) / 100;
const inRange = (value: number | null) => value === null || (value >= 0 && value <= 100);

export function neededScore(rows: ScoreRow[], target: number | null): NeededScore {
  const used = rows.filter((row) => row.weight !== null || row.score !== null);
  if (!used.every((row) => inRange(row.weight) && inRange(row.score)) || !inRange(target)) {
    return { kind: "needs-input", which: "out-of-range" };
  }
  if (!used.some((row) => row.weight !== null)) return { kind: "needs-input", which: "weights" };
  if (used.some((row) => row.weight === null)) {
    return { kind: "needs-input", which: "missing-weight" };
  }

  const sum = round2(used.reduce((total, row) => total + (row.weight ?? 0), 0));
  if (sum !== 100) return { kind: "weights", sum, difference: round2(100 - sum) };
  if (target === null) return { kind: "needs-input", which: "target" };

  let earned = 0;
  let remaining = 0;
  const names: string[] = [];
  for (const { name, weight, score } of used) {
    if (!weight) continue;
    if (score === null) {
      remaining += weight;
      names.push(name.trim());
    } else {
      earned += (weight * score) / 100;
    }
  }

  // Totals are rounded down so a near miss never reads as the target.
  if (names.length === 0) {
    return { kind: "final", total: floor1(earned), met: earned >= target - EPSILON };
  }
  if (earned >= target - EPSILON) return { kind: "reached" };
  const needed = ((target - earned) / remaining) * 100;
  if (needed > 100 + EPSILON) return { kind: "impossible", best: floor1(earned + remaining) };
  return { kind: "needed", score: ceil1(needed), names };
}
