import { describe, expect, it } from "vitest";
import { scheduleReview } from "./fsrs";

describe("FSRS review scheduling", () => {
  const now = new Date("2026-09-29T03:00:00.000Z");

  it("brings a failed recall back in a day or so, never the same day", () => {
    const result = scheduleReview(null, 1, now);
    expect(result.card.reps).toBe(1);
    expect(result.card.lapses).toBe(0);
    const days = (Date.parse(result.card.dueAt) - now.getTime()) / 86_400_000;
    expect(days).toBeGreaterThanOrEqual(1);
    expect(days).toBeLessThanOrEqual(3);
  });

  it("gives an easy recall a longer first interval than good", () => {
    const good = scheduleReview(null, 3, now);
    const easy = scheduleReview(null, 4, now);
    expect(new Date(easy.card.dueAt).getTime()).toBeGreaterThan(
      new Date(good.card.dueAt).getTime(),
    );
  });

  it("continues scheduling from stored memory state", () => {
    const first = scheduleReview(null, 3, now);
    const secondAt = new Date(first.card.dueAt);
    const second = scheduleReview(first.card, 3, secondAt);
    expect(second.card.reps).toBe(2);
    expect(second.card.stability).toBeGreaterThanOrEqual(first.card.stability);
    expect(new Date(second.card.dueAt).getTime()).toBeGreaterThan(secondAt.getTime());
  });
});
