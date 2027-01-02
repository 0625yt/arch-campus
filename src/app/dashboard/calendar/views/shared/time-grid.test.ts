import { describe, expect, it } from "vitest";
import type { EventView } from "@/lib/data/events";
import {
  eventDisplayDateKeys,
  eventOccursOnDateKey,
  gridMinuteAtOffset,
  isLongTimedEvent,
  layoutDayEvents,
  layoutEventSpans,
  nowPillTop,
  weekDateKeys,
} from "./time-grid";

function event(overrides: Partial<EventView> = {}): EventView {
  return {
    id: "event-1",
    courseId: null,
    courseName: null,
    courseColor: null,
    courseTermStart: null,
    courseTermEnd: null,
    kind: "etc",
    title: "일정",
    notes: null,
    startsAt: "2026-07-20T15:00:00.000Z",
    endsAt: null,
    allDay: false,
    weightPercent: null,
    confidence: null,
    confirmed: true,
    sourceMaterialId: null,
    sourceMaterialTitle: null,
    sourceMaterialType: null,
    color: null,
    location: null,
    recurrenceRule: null,
    reminderMinutes: null,
    ...overrides,
  };
}

describe("calendar event date display", () => {
  it("종료가 없는 시간 일정은 KST 시작일에 표시한다", () => {
    const value = event();
    expect(eventOccursOnDateKey(value, "2026-07-21")).toBe(true);
    expect(eventOccursOnDateKey(value, "2026-07-22")).toBe(false);
  });

  it("여러 날 종일 일정은 시작일과 종료일을 모두 포함한다", () => {
    const value = event({
      allDay: true,
      startsAt: "2026-07-20T15:00:00.000Z",
      endsAt: "2026-07-23T14:59:00.000Z",
    });
    expect(eventDisplayDateKeys(value)).toEqual(["2026-07-21", "2026-07-22", "2026-07-23"]);
    expect(eventOccursOnDateKey(value, "2026-07-23")).toBe(true);
    expect(eventOccursOnDateKey(value, "2026-07-24")).toBe(false);
  });

  it("종료가 없거나 잘못 앞선 종일 일정은 시작일 한 칸에만 표시한다", () => {
    expect(eventDisplayDateKeys(event({ allDay: true }))).toEqual(["2026-07-21"]);
    expect(
      eventDisplayDateKeys(event({ allDay: true, endsAt: "2026-07-19T15:00:00.000Z" })),
    ).toEqual(["2026-07-21"]);
  });
});

describe("calendar spans", () => {
  const overnight = event({
    startsAt: "2026-11-28T22:00:00+09:00",
    endsAt: "2026-11-29T02:00:00+09:00",
  });

  it("clips overnight events to the two KST days and excludes a midnight end date", () => {
    expect(eventDisplayDateKeys(overnight)).toEqual(["2026-11-28", "2026-11-29"]);
    expect(layoutDayEvents([overnight], "2026-11-28")[0]).toMatchObject({
      topPx: 22 * 48,
      heightPx: 2 * 48,
    });
    expect(layoutDayEvents([overnight], "2026-11-29")[0]).toMatchObject({
      topPx: 0,
      heightPx: 2 * 48,
    });
    expect(eventDisplayDateKeys({ ...overnight, endsAt: "2026-11-29T00:00:00+09:00" })).toEqual([
      "2026-11-28",
    ]);
    expect(isLongTimedEvent(overnight)).toBe(false);
    expect(isLongTimedEvent({ ...overnight, endsAt: "2026-11-30T00:00:00+09:00" })).toBe(true);
  });

  it("packs overlapping spans into separate lanes and shows week and month continuation", () => {
    const examPeriod = event({
      allDay: true,
      startsAt: "2026-11-26T00:00:00+09:00",
      endsAt: "2026-12-02T23:59:00+09:00",
    });
    const before = layoutEventSpans([overnight, examPeriod], weekDateKeys("2026-11-22"));
    expect(before).toMatchObject([
      { first: 4, last: 6, lane: 0, continuesBefore: false, continuesAfter: true },
      { first: 6, last: 6, lane: 1, continuesBefore: false, continuesAfter: true },
    ]);
    const after = layoutEventSpans([overnight, examPeriod], weekDateKeys("2026-11-29"));
    expect(after).toMatchObject([
      { first: 0, last: 3, lane: 0, continuesBefore: true, continuesAfter: false },
      { first: 0, last: 0, lane: 1, continuesBefore: true, continuesAfter: false },
    ]);
  });

  it("uses one width for connected timed overlaps and snaps clicks to half-hour slots", () => {
    const date = "2026-11-28";
    const result = layoutDayEvents(
      [
        event({ startsAt: `${date}T10:00:00+09:00`, endsAt: `${date}T12:00:00+09:00` }),
        event({ startsAt: `${date}T10:30:00+09:00`, endsAt: `${date}T11:00:00+09:00` }),
        event({ startsAt: `${date}T11:00:00+09:00`, endsAt: `${date}T13:00:00+09:00` }),
        event({ startsAt: `${date}T11:30:00+09:00`, endsAt: `${date}T13:00:00+09:00` }),
      ],
      date,
    );
    expect(result.map(({ totalColumns }) => totalColumns)).toEqual([3, 3, 3, 3]);
    expect(gridMinuteAtOffset(24, 6, false)).toBe(390);
    expect(gridMinuteAtOffset(-1, 6, false)).toBe(360);
    expect(gridMinuteAtOffset(24, 6, true)).toBe(480);
  });
});

describe("nowPillTop", () => {
  it("stays on the current time when clear of the hour labels", () => {
    expect(nowPillTop(9 * 60 + 29, 0)).toBeCloseTo(9 * 48 + 23.2);
  });

  it("is nudged off a nearby hour label on either side", () => {
    expect(nowPillTop(9 * 60 + 5, 0)).toBe(9 * 48 + 17);
    expect(nowPillTop(9 * 60 + 55, 6)).toBe(4 * 48 - 17);
  });
});
