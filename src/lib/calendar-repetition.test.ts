import { describe, expect, it } from "vitest";
import { buildRepeatOccurrences } from "./calendar-repetition";

const input = {
  startsAt: "2026-12-31T22:00:00+09:00",
  endsAt: "2027-01-01T01:00:00+09:00",
  frequency: "weekly",
  until: "2027-01-14",
} as const;

describe("calendar repeat occurrences", () => {
  it("preserves KST time and overnight duration across the year boundary", () => {
    expect(buildRepeatOccurrences(input)).toEqual({
      dates: [
        { startsAt: "2026-12-31T13:00:00.000Z", endsAt: "2026-12-31T16:00:00.000Z" },
        { startsAt: "2027-01-07T13:00:00.000Z", endsAt: "2027-01-07T16:00:00.000Z" },
        { startsAt: "2027-01-14T13:00:00.000Z", endsAt: "2027-01-14T16:00:00.000Z" },
      ],
    });
  });
  it("keeps untimed endpoints empty and rejects inconsistent or oversized repeats", () => {
    expect(
      buildRepeatOccurrences({ ...input, frequency: "biweekly", endsAt: null }).dates?.map(
        (date) => date.endsAt,
      ),
    ).toEqual([null, null]);
    expect(buildRepeatOccurrences({ ...input, until: "2027-01-05" }).error).toBeTruthy();
    expect(buildRepeatOccurrences({ ...input, until: "2028-01-02" }).error).toBeTruthy();
    expect(
      buildRepeatOccurrences({ ...input, frequency: "daily", endsAt: "2027-01-02T01:00:00+09:00" })
        .error,
    ).toBeTruthy();
  });

  it("uses the original day of the month after a shorter month", () => {
    const result = buildRepeatOccurrences({
      startsAt: "2027-01-31T09:00:00+09:00",
      endsAt: null,
      frequency: "monthly",
      until: "2027-04-30",
    });
    expect(result.dates?.map((date) => date.startsAt)).toEqual([
      "2027-01-31T00:00:00.000Z",
      "2027-02-28T00:00:00.000Z",
      "2027-03-31T00:00:00.000Z",
      "2027-04-30T00:00:00.000Z",
    ]);
  });

  it("uses February 28 in non-leap years and restores February 29 in leap years", () => {
    const result = buildRepeatOccurrences({
      startsAt: "2028-02-29T22:00:00+09:00",
      endsAt: "2028-03-01T01:00:00+09:00",
      frequency: "yearly",
      until: "2032-02-29",
    });
    expect(result.dates?.map((date) => date.startsAt)).toEqual([
      "2028-02-29T13:00:00.000Z",
      "2029-02-28T13:00:00.000Z",
      "2030-02-28T13:00:00.000Z",
      "2031-02-28T13:00:00.000Z",
      "2032-02-29T13:00:00.000Z",
    ]);
    expect(result.dates?.[1].endsAt).toBe("2029-02-28T16:00:00.000Z");
  });
});
