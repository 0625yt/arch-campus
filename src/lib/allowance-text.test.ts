import { describe, expect, it } from "vitest";
import { allowanceText } from "./allowance-text";

const base = { meter: "question", unit: "개", resetsAt: "2027-01-31T15:00:00.000Z" } as const;

describe("allowanceText", () => {
  it("says what is left this month", () => {
    expect(allowanceText({ ...base, left: 42, scope: "month" })).toBe("이번 달 42개 남았어요");
  });
  it("says when an empty month fills again, in KST", () => {
    expect(allowanceText({ ...base, left: 0, scope: "month" })).toBe(
      "이번 달 한도를 다 썼어요. 2월 1일에 다시 채워져요",
    );
  });
  it("names today when the daily chat cap is what runs out", () => {
    expect(allowanceText({ ...base, meter: "chat", unit: "회", left: 3, scope: "day" })).toBe(
      "오늘 3회 남았어요",
    );
  });
});
