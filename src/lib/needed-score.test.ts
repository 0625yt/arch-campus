import { describe, expect, it } from "vitest";
import { neededScore, type ScoreRow } from "./needed-score";

const row = (weight: number | null, score: number | null = null, name = "기말고사"): ScoreRow => ({
  name,
  weight,
  score,
});

describe("neededScore", () => {
  it("asks for what is missing", () => {
    expect(neededScore([row(null)], 90)).toEqual({ kind: "needs-input", which: "weights" });
    expect(neededScore([row(100), row(null, 80)], 90)).toEqual({
      kind: "needs-input",
      which: "missing-weight",
    });
    expect(neededScore([row(100)], null)).toEqual({ kind: "needs-input", which: "target" });
    expect(neededScore([row(100, 101)], 90)).toEqual({
      kind: "needs-input",
      which: "out-of-range",
    });
    expect(neededScore([row(Number.NaN)], 90)).toEqual({
      kind: "needs-input",
      which: "out-of-range",
    });
  });

  it("reports weights that do not add to 100", () => {
    expect(neededScore([row(40), row(50)], 90)).toEqual({
      kind: "weights",
      sum: 90,
      difference: 10,
    });
    expect(neededScore([row(60), row(50)], 90)).toMatchObject({ sum: 110, difference: -10 });
    expect(neededScore([row(33.3), row(33.3), row(33.4)], 90).kind).toBe("needed");
  });

  it("averages over every unscored row and ignores empty rows", () => {
    const rows = [row(20, 100, "출석"), row(40, null, "중간"), row(40), row(null)];
    expect(neededScore(rows, 80)).toEqual({
      kind: "needed",
      score: 75,
      names: ["중간", "기말고사"],
    });
  });

  it("rounds up to one decimal without float noise", () => {
    expect(neededScore([row(100)], 81.1000001)).toMatchObject({ score: 81.1 });
    expect(neededScore([row(30, 70), row(70)], 77.77)).toMatchObject({ score: 81.1 });
    expect(neededScore([row(100)], 81.11)).toMatchObject({ score: 81.2 });
  });

  it("knows when the target is secured or out of reach", () => {
    expect(neededScore([row(70, 100), row(30)], 70)).toEqual({ kind: "reached" });
    expect(neededScore([row(30, 100), row(70)], 100)).toMatchObject({ score: 100 });
    expect(neededScore([row(30, 57), row(70)], 90)).toEqual({ kind: "impossible", best: 87.1 });
  });

  it("totals a fully scored course without rounding a near miss up", () => {
    expect(neededScore([row(50, 90), row(50, 89.92)], 90)).toEqual({
      kind: "final",
      total: 89.9,
      met: false,
    });
    expect(neededScore([row(100, 90)], 90)).toEqual({ kind: "final", total: 90, met: true });
  });
});
