"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { calendarEventBackground, calendarEventInk } from "@/lib/calendar-event-style";
import type { EventView } from "@/lib/data/events";
import {
  addDaysToDateKey,
  dateKeyToDayNumber,
  kstDateKey,
  kstTimeLabel,
  weekdayOfDateKey,
} from "@/lib/kst";
import { useIsDark } from "../use-mobile";
import { isStudyEvent, studyAction, studyTargetTime } from "./calendar-study";
import { eventDateRange, eventTimeOnDay } from "./views/shared/time-grid";

export const AGENDA_DAYS = 30;
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
const STUDY_LABELS: Partial<Record<EventView["kind"], string>> = {
  exam: "시험",
  assignment: "과제",
  presentation: "발표",
};

export function AgendaView({
  events,
  startDate,
  today,
  kindFilter,
  onKindFilterChange,
  loading,
  onSelect,
}: {
  events: Map<string, EventView[]>;
  startDate: string;
  today: string;
  kindFilter: string;
  onKindFilterChange: (value: string) => void;
  loading: boolean;
  onSelect: (event: EventView, anchor: DOMRect) => void;
}) {
  const [search, setSearch] = useState("");
  const [courseFilter, setCourseFilter] = useState("");
  const dark = useIsDark();
  const studyMode = kindFilter === "study";
  const studyEvents = new Map<string, EventView[]>();
  const studyCourses = new Map<string, string>();

  if (studyMode) {
    const end = addDaysToDateKey(startDate, AGENDA_DAYS);
    const savedEvents = new Map<string, EventView>();
    for (const dayEvents of events.values()) {
      for (const event of dayEvents) savedEvents.set(event.id, event);
    }
    for (const event of savedEvents.values()) {
      if (!isStudyEvent(event)) continue;
      const date = kstDateKey(studyTargetTime(event));
      if (date < startDate || date >= end) continue;
      const dayEvents = studyEvents.get(date) ?? [];
      dayEvents.push(event);
      studyEvents.set(date, dayEvents);
      if (event.courseId && event.courseName) studyCourses.set(event.courseId, event.courseName);
    }
  }
  const activeCourse = studyCourses.has(courseFilter) ? courseFilter : "";
  const terms = search.trim().toLocaleLowerCase("ko-KR").split(/\s+/).filter(Boolean);
  const days = Array.from({ length: AGENDA_DAYS }, (_, index) => {
    const date = addDaysToDateKey(startDate, index);
    const dayEvents = ((studyMode ? studyEvents : events).get(date) ?? [])
      .filter((event) => {
        if (!studyMode && date !== startDate && eventDateRange(event).start !== date) return false;
        if (!studyMode && kindFilter !== "all" && event.kind !== kindFilter) return false;
        if (studyMode && activeCourse && event.courseId !== activeCourse) return false;
        const searchable = [event.title, event.courseName, event.location]
          .join(" ")
          .toLocaleLowerCase("ko-KR");
        return terms.every((term) => searchable.includes(term));
      })
      .sort(
        (a, b) =>
          Number(b.allDay) - Number(a.allDay) ||
          Date.parse(studyMode ? studyTargetTime(a) : a.startsAt) -
            Date.parse(studyMode ? studyTargetTime(b) : b.startsAt),
      );
    return { date, events: dayEvents };
  }).filter((day) => day.events.length > 0);

  return (
    <section className="mt-4 divide-y divide-line" aria-label="일정 목록">
      <div className="flex flex-wrap gap-2 pb-3">
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-line bg-white px-3 text-fg-muted focus-within:border-[var(--color-apple-action)] sm:max-w-xs">
          <Search size={16} className="shrink-0" aria-hidden />
          <input
            type="search"
            aria-label="목록 일정 검색"
            placeholder="제목, 과목, 장소 검색"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="min-h-11 min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-muted"
          />
        </label>
        <select
          aria-label="목록 일정 유형"
          value={kindFilter}
          onChange={(event) => onKindFilterChange(event.target.value)}
          className="min-h-11 rounded-lg border border-line bg-white px-2 text-sm text-fg"
        >
          <option value="all">모든 유형</option>
          <option value="study">시험과 마감</option>
          <option value="exam">시험</option>
          <option value="assignment">과제</option>
          <option value="presentation">발표</option>
          <option value="class">수업</option>
          <option value="etc">기타</option>
        </select>
        {studyMode && studyCourses.size > 1 && (
          <select
            aria-label="학업 일정 과목"
            value={activeCourse}
            onChange={(event) => setCourseFilter(event.currentTarget.value)}
            className="min-h-11 max-w-full rounded-lg border border-line bg-white px-2 text-sm text-fg"
          >
            <option value="">모든 과목</option>
            {[...studyCourses.entries()]
              .sort(([, a], [, b]) => a.localeCompare(b, "ko"))
              .map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
          </select>
        )}
      </div>
      {days.length === 0 && (
        <p className="py-9 text-center text-sm text-fg-muted" role="status">
          {loading
            ? "일정을 불러오는 중이에요."
            : search.trim() || activeCourse
              ? "검색 조건에 맞는 일정이 없어요."
              : studyMode
                ? "이 기간에 예정된 시험, 과제, 발표가 없어요."
                : "이 기간에 예정된 일정이 없어요."}
        </p>
      )}
      {days.map(({ date, events: dayEvents }) => {
        const [, month, day] = date.split("-").map(Number);
        const remaining = dateKeyToDayNumber(date) - dateKeyToDayNumber(today);
        return (
          <section key={date} className="py-3 sm:grid sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-3">
            <h3 className="px-1 py-2 text-[14px] wght-560 text-fg">
              {month}월 {day}일 {WEEKDAYS[weekdayOfDateKey(date)]}요일
              {studyMode && remaining >= 0 && (
                <span className="ml-2 text-xs tabular-nums text-[var(--color-apple-action)] sm:ml-0 sm:mt-1 sm:block">
                  {remaining === 0 ? "오늘" : `D-${remaining}`}
                </span>
              )}
            </h3>
            <ul className="grid min-w-0">
              {dayEvents.map((event) => {
                const timeLabel = studyMode
                  ? event.allDay
                    ? "종일"
                    : kstTimeLabel(studyTargetTime(event))
                  : eventTimeOnDay(event, date);
                const action = studyMode ? studyAction(event) : null;
                return (
                  <li
                    key={event.id}
                    className="flex min-w-0 flex-wrap items-center border-b border-line last:border-b-0"
                  >
                    <button
                      type="button"
                      onClick={(pointer) =>
                        onSelect(event, pointer.currentTarget.getBoundingClientRect())
                      }
                      className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-md px-1 text-left transition-colors hover:bg-[var(--color-surface-cream)] focus-visible:outline-2 focus-visible:outline-[var(--color-accent)]"
                    >
                      <span
                        className="min-w-[54px] shrink-0 px-1.5 rounded-[10px] py-1 text-center text-[13px] tabular-nums wght-600"
                        style={{
                          backgroundColor: calendarEventBackground(event, dark, 24),
                          color: calendarEventInk(event, dark),
                        }}
                      >
                        {timeLabel}
                      </span>
                      <span className="min-w-0 break-words py-2.5 text-[15px] wght-500 text-fg">
                        {event.title}
                        {studyMode && (
                          <span className="mt-0.5 block text-[13px] wght-400 text-fg-muted">
                            {[
                              STUDY_LABELS[event.kind],
                              event.courseName,
                              !event.confirmed ? "확인 필요" : null,
                            ]
                              .filter(Boolean)
                              .join(", ")}
                          </span>
                        )}
                      </span>
                    </button>
                    {action && (
                      <Link
                        href={action.href}
                        className="inline-flex min-h-11 shrink-0 items-center px-3 text-[13px] wght-500 text-[var(--color-apple-action)] hover:underline"
                      >
                        {action.label}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </section>
  );
}
