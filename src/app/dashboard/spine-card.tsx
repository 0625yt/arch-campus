"use client";

import { ArrowUpRight, BookOpen, MapPin, Mic } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { courseAccentRgb } from "@/lib/course-palette";
import type { CourseListItem } from "@/lib/data/materials";
import {
  buildTimetable,
  findNowAndNext,
  formatUntil,
  isKstToday,
  minutesUntilSlot,
  weekdayKoShort,
} from "@/lib/timetable-grid";

export function SpineCard({ courses, now }: { courses: CourseListItem[]; now: Date }) {
  const data = useMemo(
    () => buildTimetable(courses.filter((course) => course.category === "semester")),
    [courses],
  );
  const { current, next } = findNowAndNext(data, now, true);
  const slot = current ?? next;
  if (!slot) return null;

  const { r, g, b } = courseAccentRgb(slot.courseName, slot.color);
  const minutes = minutesUntilSlot(slot, now);
  const startsToday = isKstToday(slot.slot.weekday, now) && minutes > 0;
  const courseHref = `/dashboard/study/${encodeURIComponent(slot.courseId)}`;
  const recordable = Boolean(current) || (startsToday && minutes <= 10);
  const timing = current
    ? `${current.slot.endLabel}까지`
    : startsToday
      ? `${slot.slot.startLabel} 시작, ${formatUntil(minutes)}`
      : `${weekdayKoShort(slot.slot.weekday)}요일 ${slot.slot.startLabel} 시작`;

  return (
    <section
      aria-label={current ? "지금 수업" : "다음 수업"}
      className="relative flex min-h-[84px] min-w-0 items-center justify-between gap-2 border-b border-line pb-3 pt-1 sm:gap-4"
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-[13px] wght-500 text-accent">
            {current ? "진행 중" : "다음 수업"}
          </span>
          <span
            aria-hidden
            className="h-2.5 w-2.5 shrink-0 self-center rounded-[3px]"
            style={{ backgroundColor: `rgb(${r} ${g} ${b})` }}
          />
          <h2 className="break-words text-[17px] wght-560 leading-tight text-fg sm:text-[19px]">
            {slot.courseName}
          </h2>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-fg-muted sm:text-sm">
          <span className="wght-500 tabular-nums text-fg">{timing}</span>
          {slot.location?.trim() && (
            <span className="flex min-w-0 items-center gap-1">
              <MapPin size={13} className="shrink-0" aria-hidden />
              <span className="break-words">{slot.location.trim()}</span>
            </span>
          )}
        </div>
      </div>
      {recordable ? (
        // In class (or about to start): recording is the one action, course files sit beside it.
        <div className="flex shrink-0 items-center gap-1.5">
          <Link
            href={`${courseHref}/lectures`}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-accent px-4 text-[13px] wght-500 text-on-accent transition-opacity hover:opacity-90"
          >
            <Mic size={15} aria-hidden /> 녹음 시작
          </Link>
          <Link
            href={courseHref}
            aria-label="과목 자료"
            className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-line-strong bg-bg text-fg transition-colors hover:bg-surface-strong"
          >
            <BookOpen size={16} aria-hidden />
          </Link>
        </div>
      ) : (
        <Link
          href={courseHref}
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-line-strong bg-bg px-3.5 text-[13px] wght-500 text-fg transition-colors hover:bg-surface-strong sm:px-4"
        >
          <BookOpen className="hidden sm:block" size={15} aria-hidden />
          과목 자료 <ArrowUpRight size={13} aria-hidden />
        </Link>
      )}
    </section>
  );
}
