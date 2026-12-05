"use client";

import { ArrowUpRight, BookOpen, MapPin } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import {
  courseAccentRgb,
  courseLinearGradient,
  courseLinearGradientDark,
} from "@/lib/course-palette";
import type { CourseListItem } from "@/lib/data/materials";
import {
  buildTimetable,
  findNowAndNext,
  formatUntil,
  isKstToday,
  minutesUntilSlot,
  weekdayKoShort,
} from "@/lib/timetable-grid";
import { useIsDark } from "./use-mobile";

export function SpineCard({ courses, now }: { courses: CourseListItem[]; now: Date }) {
  const isDark = useIsDark();
  const data = useMemo(
    () => buildTimetable(courses.filter((course) => course.category === "semester")),
    [courses],
  );
  const { current, next } = findNowAndNext(data, now, true);
  const slot = current ?? next;
  if (!slot) return null;

  const tint = isDark
    ? courseLinearGradientDark(slot.courseName, slot.color)
    : courseLinearGradient(slot.courseName, slot.color, 0.25);
  const { r, g, b } = courseAccentRgb(slot.courseName, slot.color);
  const minutes = minutesUntilSlot(slot, now);
  const startsToday = isKstToday(slot.slot.weekday, now) && minutes > 0;
  const timing = current
    ? `${current.slot.endLabel}까지`
    : startsToday
      ? `${slot.slot.startLabel} 시작 · ${formatUntil(minutes)}`
      : `${weekdayKoShort(slot.slot.weekday)}요일 ${slot.slot.startLabel} 시작`;

  return (
    <section
      aria-label={current ? "지금 수업" : "다음 수업"}
      className="relative flex min-h-[84px] min-w-0 items-center justify-between gap-2 overflow-hidden rounded-xl border border-line bg-surface px-4 py-2.5 sm:gap-4"
      style={{ backgroundImage: tint }}
    >
      <span
        aria-hidden
        className="absolute inset-y-0 left-0 w-[3px]"
        style={{ backgroundColor: `rgb(${r} ${g} ${b})` }}
      />
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-xs wght-620 text-accent">{current ? "진행 중" : "다음 수업"}</span>
          <h2 className="break-words text-base wght-700 leading-tight text-fg sm:text-lg">
            {slot.courseName}
          </h2>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-fg-muted sm:text-sm">
          <span className="wght-620 tabular-nums text-fg">{timing}</span>
          {slot.location?.trim() && (
            <span className="flex min-w-0 items-center gap-1">
              <MapPin size={13} className="shrink-0" aria-hidden />
              <span className="break-words">{slot.location.trim()}</span>
            </span>
          )}
        </div>
      </div>
      <Link
        href={`/dashboard/study/${encodeURIComponent(slot.courseId)}`}
        className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-line-strong bg-bg px-2.5 text-xs wght-620 text-fg transition-colors hover:bg-surface-strong sm:px-3"
      >
        <BookOpen className="hidden sm:block" size={15} aria-hidden />
        과목 자료 <ArrowUpRight size={13} aria-hidden />
      </Link>
    </section>
  );
}
