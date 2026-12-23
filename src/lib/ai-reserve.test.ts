import { describe, expect, it } from "vitest";
import { AI_RESERVE_USD, lectureReserveUsd, readAiRequestReserveUsd } from "./ai-budget";

describe("작업별 AI 비용 예약액", () => {
  it("질문은 기본 예약보다 작게, 시험·자료 작업은 크게 잡는다", () => {
    const fallback = readAiRequestReserveUsd(undefined);
    expect(AI_RESERVE_USD.chat).toBeLessThan(fallback);
    expect(AI_RESERVE_USD.none).toBeLessThan(AI_RESERVE_USD.chat);
    expect(AI_RESERVE_USD.material).toBeGreaterThan(fallback);
    expect(AI_RESERVE_USD.exam).toBeGreaterThan(fallback);
    // The reservation RPC refuses amounts below 0.001.
    for (const value of Object.values(AI_RESERVE_USD)) expect(value).toBeGreaterThanOrEqual(0.001);
  });

  it("녹음 받아쓰기는 길이에 비례하고, 다시 정리만 하면 정리 몫만 잡는다", () => {
    expect(lectureReserveUsd(3600, true)).toBeCloseTo(0.27, 5);
    expect(lectureReserveUsd(45 * 60, true)).toBeCloseTo(0.21, 5);
    expect(lectureReserveUsd(3600, false)).toBeCloseTo(0.03, 5);
    expect(lectureReserveUsd(null, true)).toBeCloseTo(0.034, 5);
    expect(lectureReserveUsd(10 ** 9, true)).toBe(10);
  });
});
