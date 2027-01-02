/**
 * 주 뷰·일 뷰 공용 시간 그리드 유틸.
 *
 * 책임:
 *   1) 이벤트의 그리드 내 픽셀 위치(top·height) 계산
 *   2) 같은 컬럼에서 시간이 겹치는 이벤트들을 좌→우 column으로 분할
 *   3) KST 기준 시간 추출 (ISO UTC → KST hour·minute)
 *
 * 그리드 스케일: 1시간 = HOUR_HEIGHT_PX. 컨테이너 높이 = HOUR_HEIGHT_PX × 24.
 */

import type { EventView } from "@/lib/data/events";
import {
  addDaysToDateKey,
  kstDateKey,
  kstDateKeyToIso,
  kstParts,
  kstTimeLabel,
  startOfWeekDateKey,
} from "@/lib/kst";

/** 1시간당 픽셀 높이. 주 뷰·일 뷰 동일 스케일. */
export const HOUR_HEIGHT_PX = 48;

/** 시간 컬럼 폭. 주 뷰 56px, 일 뷰 64px. */
export const TIME_AXIS_WIDTH_WEEK = 56;
export const TIME_AXIS_WIDTH_DAY = 64;

/** 이벤트 최소 높이 — 한 줄 가독 보장. */
const MIN_EVENT_HEIGHT_PX = 22;

/** Pointer slot selection snaps to the visible half-hour; keyboard activates 08:00. */
export function gridMinuteAtOffset(offset: number, startHour: number, keyboard: boolean) {
  if (keyboard) return Math.max(startHour, 8) * 60;
  return Math.min(
    1410,
    Math.max(startHour * 60, startHour * 60 + Math.floor((offset / HOUR_HEIGHT_PX) * 2) * 30),
  );
}

/** 종일 일정의 저장 종료일은 포함하고, 시간 일정은 종료 시각 직전까지만 점유한다. */
export function eventDateRange(event: EventView) {
  const start = kstDateKey(event.startsAt);
  const endMs = Date.parse(event.endsAt ?? "");
  if (!(endMs > Date.parse(event.startsAt))) return { start, end: start };
  return { start, end: kstDateKey(event.allDay ? endMs : endMs - 1) };
}

export function eventOccursOnDateKey(event: EventView, dateKey: string): boolean {
  const { start, end } = eventDateRange(event);
  return start <= dateKey && dateKey <= end;
}

export function eventDisplayDateKeys(event: EventView): string[] {
  const { start, end } = eventDateRange(event);
  const keys: string[] = [];
  for (
    let current = start;
    current <= end && keys.length < 370;
    current = addDaysToDateKey(current, 1)
  ) {
    keys.push(current);
  }
  return keys;
}

export function isLongTimedEvent(event: EventView): boolean {
  const { start, end } = eventDateRange(event);
  return (
    !event.allDay &&
    start !== end &&
    Date.parse(event.endsAt ?? "") - Date.parse(event.startsAt) >= 86_400_000
  );
}

export function eventTimeOnDay(event: EventView, dateKey: string): string {
  const { start, end } = eventDateRange(event);
  if (event.allDay) return start === end || dateKey === end ? "종일" : `${shortDate(end)}까지`;
  if (isLongTimedEvent(event) && event.endsAt) {
    return dateKey === end ? `${kstTimeLabel(event.endsAt)} 종료` : `${shortDate(end)}까지`;
  }
  if (start !== dateKey) return event.endsAt ? `~${kstTimeLabel(event.endsAt)}` : "계속";
  return kstTimeLabel(event.startsAt);
}

export function shortDate(date: string): string {
  return `${Number(date.slice(5, 7))}.${Number(date.slice(8, 10))}`;
}

export interface EventSpan {
  event: EventView;
  first: number;
  last: number;
  lane: number;
  continuesBefore: boolean;
  continuesAfter: boolean;
}

/** Pack inclusive day segments into rows, clipping at each week edge. */
export function layoutEventSpans(events: EventView[], dates: readonly string[]): EventSpan[] {
  const bounds = events
    .map((event) => ({ event, ...eventDateRange(event) }))
    .filter(({ start, end }) => start <= dates[dates.length - 1] && dates[0] <= end)
    .sort(
      (a, b) =>
        a.start.localeCompare(b.start) ||
        b.end.localeCompare(a.end) ||
        a.event.id.localeCompare(b.event.id),
    );
  const rows: number[] = [];
  return bounds.map(({ event, start, end }) => {
    const first = dates.findIndex((date) => date >= start);
    const last = dates.findLastIndex((date) => date <= end);
    const free = rows.findIndex((previousEnd) => previousEnd < first);
    const lane = free < 0 ? rows.length : free;
    rows[lane] = last;
    return {
      event,
      first,
      last,
      lane,
      continuesBefore: start < dates[first],
      continuesAfter: end > dates[last],
    };
  });
}

/** 한국어 시간 라벨 — "오전 8시", "정오", "오후 1시". macOS Calendar 톤. */
export function formatHourLabel(hour: number): string {
  if (hour === 0) return "자정";
  if (hour === 12) return "정오";
  if (hour < 12) return `오전 ${hour}시`;
  return `오후 ${hour - 12}시`;
}

export interface PositionedEvent {
  event: EventView;
  /** 그리드 컨테이너 기준 top px. */
  topPx: number;
  /** 그리드 컨테이너 기준 height px. */
  heightPx: number;
  /** 같은 시간 슬롯에서 좌→우 몇 번째 컬럼인가 (0-base). */
  columnIdx: number;
  /** 같은 시간 슬롯의 총 컬럼 수 — 카드 width = 1/totalColumns. */
  totalColumns: number;
}

/** Lay out the portion of a timed event inside the requested KST day. */
export function layoutDayEvents(events: EventView[], dateKey: string): PositionedEvent[] {
  const dayStart = Date.parse(kstDateKeyToIso(dateKey));
  const minuteOfDay = (iso: string) => (Date.parse(iso) - dayStart) / 60_000;
  const sorted = events
    .map((event) => {
      const actualStart = minuteOfDay(event.startsAt);
      const start = Math.max(0, actualStart);
      const actualEnd = event.endsAt ? minuteOfDay(event.endsAt) : actualStart + 60;
      return { event, start, end: Math.min(1440, Math.max(actualEnd, start + 30)) };
    })
    .filter(({ start, end }) => start < end)
    .sort((a, b) => a.start - b.start || b.end - a.end);

  const result: PositionedEvent[] = [];
  let group: PositionedEvent[] = [];
  let columns: number[] = [];
  let groupEnd = 0;
  function finishGroup() {
    for (const item of group) item.totalColumns = columns.length;
    result.push(...group);
  }
  for (const { event, start, end } of sorted) {
    if (start >= groupEnd && group.length) {
      finishGroup();
      group = [];
      columns = [];
    }
    const free = columns.findIndex((until) => until <= start);
    const columnIdx = free < 0 ? columns.length : free;
    columns[columnIdx] = end;
    groupEnd = Math.max(groupEnd, end);
    group.push({
      event,
      topPx: (start / 60) * HOUR_HEIGHT_PX,
      heightPx: Math.min(
        ((1440 - start) / 60) * HOUR_HEIGHT_PX,
        Math.max(((end - start) / 60) * HOUR_HEIGHT_PX, MIN_EVENT_HEIGHT_PX),
      ),
      columnIdx,
      totalColumns: 1,
    });
  }
  finishGroup();
  return result;
}

/**
 * 현재 시각을 KST 기준 분으로 변환.
 * 현재 시각 라인(빨간 가로선) 위치 계산용.
 *
 * @returns 0~1439 (자정부터 몇 분). mounted=false면 -1.
 */
export function getNowKstMinutes(mounted: boolean): number {
  if (!mounted) return -1;
  const parts = kstParts(new Date());
  return parts.hour * 60 + parts.minute;
}

/**
 * 주어진 날짜의 일요일 (주의 시작) ISO date key 반환.
 * 주 뷰의 7일 컬럼 계산용. 우리 캘린더는 일요일 시작 (월 뷰와 일치).
 */
export function startOfWeekKst(dateKey: string): string {
  return startOfWeekDateKey(dateKey);
}

/** 7일치 ISO date key 생성. */
export function weekDateKeys(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addDaysToDateKey(weekStart, index));
}

/** Scroll offset that puts `minute` just below the top of a time grid starting at `startHour`. */
export function scrollTopForMinute(minute: number, startHour: number): number {
  return Math.max(0, (minute / 60 - startHour) * HOUR_HEIGHT_PX - 24);
}

/** Closest the now pill's centre may sit to an hour label's centre without covering it. */
const NOW_PILL_CLEARANCE_PX = 17;

/** Vertical centre of the "now" pill, nudged off the nearest hour label. */
export function nowPillTop(nowMinute: number, startHour: number): number {
  const top = (nowMinute / 60 - startHour) * HOUR_HEIGHT_PX;
  const nearest = Math.round(top / HOUR_HEIGHT_PX) * HOUR_HEIGHT_PX;
  if (Math.abs(top - nearest) >= NOW_PILL_CLEARANCE_PX) return top;
  return top < nearest ? nearest - NOW_PILL_CLEARANCE_PX : nearest + NOW_PILL_CLEARANCE_PX;
}
