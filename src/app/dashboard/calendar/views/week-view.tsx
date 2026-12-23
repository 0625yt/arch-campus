"use client";

import { Repeat2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { calendarEventSurface } from "@/lib/calendar-event-style";
import type { EventView } from "@/lib/data/events";
import { formatEventCompact, formatEventLabel } from "@/lib/format-event";
import { weekdayOfDateKey } from "@/lib/kst";
import { useIsDark } from "../../use-mobile";
import { EventSpanGrid } from "./shared/event-span-grid";
import {
  eventOccursOnDateKey,
  formatHourLabel,
  getNowKstMinutes,
  gridMinuteAtOffset,
  HOUR_HEIGHT_PX,
  isLongTimedEvent,
  layoutDayEvents,
  layoutEventSpans,
  weekDateKeys,
} from "./shared/time-grid";

/**
 * 주 뷰 — 시간×요일 그리드 (macOS Calendar 톤).
 *
 * 레이아웃:
 *   [             종일 띠 (allDay 이벤트, 가변 높이)              ]
 *   [시간축 | 일 | 월 | 화 | 수 | 목 | 금 | 토 ]
 *   [ 00:00 |    ...                              ] ← 48px/시간 × 24
 *   ...
 *   [ 23:00 |                                     ]
 *
 * 진입 시 08:00 위치로 스크롤. 현재 시각 빨간 가로선.
 * viewMode === "timetable"이면 kind === "class" 이벤트만 필터.
 */

/** Phone time-axis width in px; matches the `w-11` / `scroll-pl-11` classes below. */
const TIME_AXIS_WIDTH_PHONE = 44;

const WEEKDAYS_FULL = ["일", "월", "화", "수", "목", "금", "토"];

interface WeekViewProps {
  /** 주의 시작일 (일요일) ISO date key "YYYY-MM-DD" */
  weekStart: string;
  todayKey: string;
  focusDate: string;
  /** 이 주 범위의 이벤트들 (호출자에서 prefilter 불필요 — 컴포넌트에서 날짜로 분류) */
  events: EventView[];
  /** "all" | "timetable" — timetable이면 class kind만 표시 */
  viewMode: "all" | "timetable";
  onSelectEvent?: (event: EventView, anchorRect: DOMRect) => void;
  onSelectEmpty?: (dateKey: string, minute: number) => void;
  onSelectDate?: (dateKey: string) => void;
}

export function WeekView({
  weekStart,
  todayKey,
  focusDate,
  events,
  viewMode,
  onSelectEvent,
  onSelectEmpty,
  onSelectDate,
}: WeekViewProps) {
  const isDark = useIsDark();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  const [nowMin, setNowMin] = useState(-1);
  const [expandedWeek, setExpandedWeek] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
    setNowMin(getNowKstMinutes(true));
    const t = setInterval(() => setNowMin(getNowKstMinutes(true)), 60_000);
    return () => clearInterval(t);
  }, []);

  // 진입 시 스크롤 — 시간표 모드(06시 시작)는 그리드 top, 일반 모드는 08시.
  const startHourForScroll = viewMode === "timetable" ? 6 : 0;
  useEffect(() => {
    if (!mounted || !scrollRef.current) return;
    const target =
      viewMode === "timetable" ? 0 : Math.max(0, (8 - startHourForScroll) * HOUR_HEIGHT_PX - 24);
    scrollRef.current.scrollTop = target;
  }, [mounted, viewMode, startHourForScroll]);

  const dateKeys = useMemo(() => weekDateKeys(weekStart), [weekStart]);

  // Phones show three days at a time inside one two-axis scroller: the time axis and day
  // header stay pinned while the days swipe sideways (snap per day). On first paint the
  // focused day becomes the first visible column (clamped so the week end still fills).
  useEffect(() => {
    if (!mounted || !scrollRef.current) return;
    if (!window.matchMedia("(max-width: 639px)").matches) return;
    const focusIndex = dateKeys.indexOf(focusDate);
    if (focusIndex < 0) return;
    const frame = window.requestAnimationFrame(() => {
      const scroller = scrollRef.current;
      if (!scroller) return;
      const axis = TIME_AXIS_WIDTH_PHONE;
      const dayWidth = (scroller.scrollWidth - axis) / 7;
      scroller.scrollLeft = Math.min(
        focusIndex * dayWidth,
        scroller.scrollWidth - scroller.clientWidth,
      );
    });
    return () => window.cancelAnimationFrame(frame);
  }, [dateKeys, focusDate, mounted]);

  // viewMode 필터
  const filtered = viewMode === "timetable" ? events.filter((e) => e.kind === "class") : events;

  const spans = layoutEventSpans(
    filtered.filter((event) => event.allDay || isLongTimedEvent(event)),
    dateKeys,
  );
  const expanded = expandedWeek === weekStart;
  const hiddenCount = spans.filter((span) => span.lane >= 3).length;
  const timed = filtered.filter((event) => !event.allDay && !isLongTimedEvent(event));

  // 시간표만 모드는 06시부터 (새벽은 학생 컨텍스트 X). 일반 모드는 0시부터.
  const startHour = viewMode === "timetable" ? 6 : 0;
  const visibleHours = 24 - startHour;
  const gridHeight = visibleHours * HOUR_HEIGHT_PX;

  // Sticky cells sit over scrolling content, so they need a near-opaque wash of the page.
  const pinnedSurface = "bg-[color-mix(in_srgb,var(--color-bg)_90%,transparent)] backdrop-blur-md";
  const axisWidth = "w-11 sm:w-14";

  return (
    // One scroller for both axes. Phone (<sm): the inner track is axis + 7 × (⅓ of the
    // remaining width), so exactly three days are readable at once and the rest swipe in.
    // sm+: the track is the full width and only vertical scrolling happens.
    <div
      ref={scrollRef}
      className="relative mt-3 max-h-[max(420px,calc(100dvh-260px))] snap-x snap-mandatory scroll-pl-11 overflow-auto overscroll-x-contain sm:mt-4 sm:max-h-[640px] sm:snap-none sm:scroll-pl-0"
    >
      <div className="w-[calc(2.75rem+(100%-2.75rem)*7/3)] sm:w-full">
        {/* Only the weekday/date row is pinned. The all-day band scrolls away with the grid,
            so an expanded band with many lanes can never cover the timed hours. */}
        <div className={`sticky top-0 z-[6] ${pinnedSurface}`}>
          <div className="flex border-b border-[var(--color-line)]">
            <div className={`sticky left-0 z-[7] shrink-0 ${axisWidth} ${pinnedSurface}`} />
            {dateKeys.map((key) => {
              const day = Number(key.slice(8, 10));
              const dow = weekdayOfDateKey(key);
              const isToday = key === todayKey;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onSelectDate?.(key)}
                  className="flex min-h-12 flex-1 snap-start items-baseline gap-1.5 rounded-t-md px-2 pb-2.5 pt-1 text-left transition-colors hover:bg-[var(--color-surface-cream)] focus-visible:outline-2 focus-visible:outline-[var(--color-apple-action)]"
                  aria-label={`${Number(key.slice(5, 7))}월 ${day}일 ${WEEKDAYS_FULL[dow]}요일 보기`}
                >
                  <span
                    className={`tabular-nums text-[19px] wght-500 sm:text-[22px] ${
                      isToday ? "text-[var(--color-apple-action)]" : "text-[var(--color-apple-ink)]"
                    }`}
                    style={{ letterSpacing: "-0.02em" }}
                  >
                    {day}
                  </span>
                  <span
                    className={`text-[12px] sm:text-[13px] ${
                      isToday
                        ? "text-[var(--color-apple-action)]"
                        : dow === 0
                          ? "text-[var(--color-urgent-strong)]"
                          : "text-[var(--color-apple-muted)]"
                    }`}
                  >
                    {WEEKDAYS_FULL[dow]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {spans.length > 0 && (
          <div className="flex border-b border-[var(--color-line)] py-1">
            <div
              className={`sticky left-0 z-[7] shrink-0 pr-2 pt-1.5 text-right text-[11px] text-[var(--color-apple-muted)] ${axisWidth} ${pinnedSurface}`}
            >
              종일
            </div>
            <div className="min-w-0 flex-1">
              <EventSpanGrid
                view="week"
                spans={expanded ? spans : spans.filter((span) => span.lane < 3)}
                dark={isDark}
                onSelect={onSelectEvent}
              />
              {hiddenCount > 0 && (
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setExpandedWeek(expanded ? null : weekStart)}
                  className="sticky left-11 mx-1 inline-flex min-h-11 items-center px-2 text-[13px] wght-500 text-[var(--color-apple-action)] hover:underline sm:left-14"
                >
                  {expanded ? "기간 일정 접기" : `기간 일정 ${hiddenCount}개 더 보기`}
                </button>
              )}
            </div>
          </div>
        )}

        {/* 시간 그리드 — 24시간 */}
        <div className="flex" style={{ height: gridHeight }}>
          {/* 시간축 — 가로로 밀어도 왼쪽에 고정. 현재 시각은 파란 알약이 라벨을 대신한다. */}
          <div className={`sticky left-0 z-[5] shrink-0 ${axisWidth} ${pinnedSurface}`}>
            {Array.from({ length: visibleHours }, (_, i) => startHour + i).map((h) => {
              // 현재 시각이 이 1시간 슬롯 안에 있으면 라벨 숨김 (알약이 자리 가져감)
              const nowInSlot = nowMin >= h * 60 && nowMin < (h + 1) * 60;
              if (nowInSlot && dateKeys.includes(todayKey)) return null;
              if (h === startHour && startHour === 0) return null;
              return (
                <div
                  key={h}
                  className="absolute right-1.5 -translate-y-1/2 whitespace-nowrap text-[11px] tabular-nums text-[var(--color-apple-muted)] sm:right-2.5"
                  style={{ top: (h - startHour) * HOUR_HEIGHT_PX, letterSpacing: "-0.006em" }}
                >
                  <span className="sm:hidden">{h}시</span>
                  <span className="hidden sm:inline">{formatHourLabel(h)}</span>
                </div>
              );
            })}
            {dateKeys.includes(todayKey) && nowMin >= startHour * 60 && (
              <div
                aria-hidden
                className="absolute right-0.5 -translate-y-1/2 rounded-full bg-[var(--color-apple-action)] px-1.5 py-[1px] text-[10px] wght-600 tabular-nums text-on-accent sm:right-1"
                style={{
                  top: (nowMin / 60 - startHour) * HOUR_HEIGHT_PX,
                  letterSpacing: "-0.006em",
                }}
              >
                {formatNowTime(nowMin)}
              </div>
            )}
          </div>

          {/* 7일 컬럼 */}
          {dateKeys.map((key) => {
            const positioned = layoutDayEvents(
              timed.filter((event) => eventOccursOnDateKey(event, key)),
              key,
            );
            const isToday = key === todayKey;
            return (
              <div
                key={key}
                className="relative flex-1 snap-start border-l border-[var(--color-line)]"
                style={{
                  backgroundColor: isToday
                    ? "color-mix(in srgb, var(--color-apple-action-soft) 60%, transparent)"
                    : undefined,
                }}
              >
                {/* 시간 hairline */}
                {Array.from({ length: visibleHours }, (_, i) => startHour + i).map((h) => (
                  <div
                    key={h}
                    className="absolute inset-x-0 border-t border-[var(--color-line)]"
                    style={{ top: (h - startHour) * HOUR_HEIGHT_PX }}
                  />
                ))}
                {/* 30분 hairline (옅게) */}
                {Array.from({ length: visibleHours }, (_, i) => startHour + i).map((h) => (
                  <div
                    key={`half-${h}`}
                    className="absolute inset-x-0 border-t border-[var(--color-line)] opacity-40"
                    style={{ top: (h - startHour) * HOUR_HEIGHT_PX + HOUR_HEIGHT_PX / 2 }}
                  />
                ))}

                {/* 빈 시간 클릭 → 새 일정 (시간 분 단위 prefill) */}
                {onSelectEmpty && (
                  <button
                    type="button"
                    aria-label={`${key} 빈 시간에 일정 추가`}
                    onClick={(e) => {
                      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                      const offsetY = e.clientY - rect.top;
                      const minute = gridMinuteAtOffset(offsetY, startHour, e.detail === 0);
                      onSelectEmpty(key, minute);
                    }}
                    className="absolute inset-0 cursor-pointer"
                  />
                )}

                {/* 이벤트 카드들 — startHour 오프셋 보정 */}
                {positioned.map(({ event, topPx, heightPx, columnIdx, totalColumns }) => {
                  const widthPct = 100 / totalColumns;
                  const leftPct = columnIdx * widthPct;
                  const adjustedTop = topPx - startHour * HOUR_HEIGHT_PX;
                  // 시작 시간이 startHour 이전이면 그리드에서 숨김 (시간표 모드 06시 이전 X)
                  if (adjustedTop + heightPx <= 0) return null;
                  const isRecurring = event.kind === "class" || Boolean(event.repeatGroupId);
                  return (
                    <button
                      key={event.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                        onSelectEvent?.(event, rect);
                      }}
                      title={formatEventLabel(event)}
                      className="absolute z-[2] overflow-hidden rounded-[8px] px-1.5 py-1 text-left sm:px-2 transition-[filter] hover:z-[4] hover:brightness-95"
                      style={{
                        top: Math.max(0, adjustedTop),
                        height: heightPx + Math.min(0, adjustedTop),
                        left: `calc(${leftPct}% + 2px)`,
                        width: `calc(${widthPct}% - 4px)`,
                        ...calendarEventSurface(event, isDark),
                        letterSpacing: "-0.012em",
                      }}
                    >
                      <div className="flex items-start justify-between gap-1">
                        {/* Room permitting, two title lines; words never split mid-syllable
                            unless a single word is wider than the whole column. */}
                        <span
                          className={`block min-w-0 break-keep wrap-anywhere text-[12px] wght-560 leading-[1.3] ${
                            heightPx >= 44 ? "line-clamp-2" : "line-clamp-1"
                          }`}
                        >
                          {formatEventCompact(event)}
                        </span>
                        {isRecurring && (
                          <Repeat2
                            aria-hidden
                            size={10}
                            strokeWidth={2}
                            className="mt-[3px] hidden shrink-0 opacity-70 sm:block"
                          />
                        )}
                      </div>
                      {heightPx >= 36 && event.endsAt && (
                        <span className="block whitespace-nowrap text-[11px] tabular-nums opacity-80">
                          {formatTimeRange(event.startsAt, event.endsAt)}
                        </span>
                      )}
                    </button>
                  );
                })}

                {/* 오늘 컬럼에 현재 시각 라인 */}
                {isToday && nowMin >= 0 && nowMin >= startHour * 60 && (
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 z-[1]"
                    style={{ top: (nowMin / 60 - startHour) * HOUR_HEIGHT_PX }}
                  >
                    <div className="border-t-2 border-[var(--color-apple-action)]" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** 현재 시각을 "H:MM" 한국어 톤으로. */
function formatNowTime(minOfDay: number): string {
  const h = Math.floor(minOfDay / 60);
  const m = minOfDay % 60;
  return `${h}:${String(m).padStart(2, "0")}`;
}

function formatTimeRange(startsAt: string, endsAt: string): string {
  const fmt = (iso: string) => {
    const d = new Date(iso);
    return new Intl.DateTimeFormat("ko-KR", {
      timeZone: "Asia/Seoul",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(d);
  };
  return `${fmt(startsAt)}–${fmt(endsAt)}`;
}
