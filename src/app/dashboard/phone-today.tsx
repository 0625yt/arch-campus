"use client";

import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import type { EventView } from "@/lib/data/events";
import type { CourseListItem } from "@/lib/data/materials";
import type { SafetySignal } from "@/lib/data/semester-safety";
import { calendarDayHref, studyTargetTime } from "@/lib/format-event";
import { dateKeyToDayNumber, kstDateKey, kstTimeLabel } from "@/lib/kst";
import { buildTimetable, isKstToday } from "@/lib/timetable-grid";

const dateLabel = new Intl.DateTimeFormat("ko-KR", {
  month: "long",
  day: "numeric",
  weekday: "long",
  timeZone: "Asia/Seoul",
});

const KIND_LABEL: Partial<Record<EventView["kind"], string>> = {
  exam: "시험",
  assignment: "과제",
  presentation: "발표",
};

interface TodayRow {
  key: string;
  minute: number;
  time: string;
  endTime: string | null;
  title: string;
  tag: string | null;
  detail: string | null;
  href: string;
  past: boolean;
}

/**
 * Phone home: today's classes and deadlines in one time-ordered list, then the nearest exam.
 * Wider screens keep the summary cards and the weekly timetable instead.
 */
export function PhoneToday({
  courses,
  events,
  signals,
  now,
  showTitle = true,
}: {
  courses: CourseListItem[];
  events: EventView[];
  signals: SafetySignal[];
  now: Date;
  /** Off when the next-class card already sits under the title above. */
  showTitle?: boolean;
}) {
  const todayKey = kstDateKey(now);
  const slots = useMemo(
    () => buildTimetable(courses.filter((course) => course.category === "semester")).slots,
    [courses],
  );
  const kst = new Date(now.getTime() + 9 * 3600000);
  const nowMinute = kst.getUTCHours() * 60 + kst.getUTCMinutes();

  const rows: TodayRow[] = [
    ...slots
      .filter((slot) => isKstToday(slot.slot.weekday, now))
      .map((slot) => ({
        key: `class-${slot.courseId}-${slot.slot.startMinute}`,
        minute: slot.slot.startMinute,
        time: slot.slot.startLabel,
        endTime: slot.slot.endLabel,
        title: slot.courseName,
        tag: null,
        detail: slot.location ?? slot.slot.location ?? null,
        href: `/dashboard/study/${encodeURIComponent(slot.courseId)}`,
        past: slot.slot.endMinute <= nowMinute,
      })),
    ...events
      .filter((event) => event.kind !== "class" && kstDateKey(studyTargetTime(event)) === todayKey)
      .map((event) => {
        const target = studyTargetTime(event);
        const at = new Date(Date.parse(target) + 9 * 3600000);
        const minute = event.allDay ? -1 : at.getUTCHours() * 60 + at.getUTCMinutes();
        return {
          key: `event-${event.id}`,
          minute,
          time: event.allDay ? "종일" : kstTimeLabel(target),
          endTime: null,
          title: event.title,
          tag: KIND_LABEL[event.kind] ?? null,
          detail: event.courseName,
          href: calendarDayHref(target),
          past: !event.allDay && minute < nowMinute,
        };
      }),
  ].sort((a, b) => a.minute - b.minute);

  // The next two exams or deadlines after today, so tomorrow's due date is never a surprise.
  const upcoming = events
    .filter((event) => KIND_LABEL[event.kind] && kstDateKey(studyTargetTime(event)) > todayKey)
    .sort((a, b) => studyTargetTime(a).localeCompare(studyTargetTime(b)))
    .slice(0, 2)
    .map((event) => ({
      event,
      days: dateKeyToDayNumber(kstDateKey(studyTargetTime(event))) - dateKeyToDayNumber(todayKey),
    }));
  const signal = signals[0];

  return (
    <section aria-label="오늘 할 일" className="sm:hidden">
      {showTitle && <PhoneTodayTitle now={now} />}

      {signal && (
        <Link
          href={signal.href}
          className="mt-3 flex min-h-11 items-center gap-2 border-y border-line text-[14px]"
        >
          <span
            className={`shrink-0 wght-600 ${signal.tone === "urgent" ? "text-urgent-strong" : "text-accent"}`}
          >
            {signal.label}
          </span>
          <span className="min-w-0 flex-1 truncate text-fg">{signal.title}</span>
        </Link>
      )}

      <ul aria-label="오늘 수업과 마감" className="mt-2">
        {rows.length === 0 && (
          <li className="py-3 text-[15px] text-fg-muted">오늘은 수업과 마감이 없어요.</li>
        )}
        {rows.map((row) => (
          <li key={row.key} className="border-b border-line last:border-b-0">
            <Link
              href={row.href}
              className={`flex min-h-14 items-start gap-4 py-3 ${row.past ? "opacity-55" : ""}`}
            >
              <span className="w-12 shrink-0 text-[14px] leading-[1.35] tabular-nums text-fg">
                {row.time}
                {row.endTime && (
                  <span className="block text-[13px] text-fg-muted">{row.endTime}</span>
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block break-words text-[16px] leading-[1.35] wght-500 text-fg">
                  {row.tag && <span className="text-[14px] wght-600 text-urgent">{row.tag} </span>}
                  {row.title}
                </span>
                {row.detail && (
                  <span className="mt-0.5 block break-words text-[13px] text-fg-muted">
                    {row.detail}
                  </span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>

      {upcoming.length > 0 && (
        <ul aria-label="다가오는 시험과 마감" className="mt-1 border-t border-line">
          {upcoming.map(({ event, days }) => (
            <li key={event.id}>
              <Link
                href={calendarDayHref(studyTargetTime(event))}
                className="flex min-h-11 items-center gap-2 text-[14px]"
              >
                <span
                  className={`w-9 shrink-0 wght-600 tabular-nums ${days <= 3 ? "text-urgent" : "text-accent"}`}
                >
                  D-{days}
                </span>
                <span className="shrink-0 text-fg-muted">{KIND_LABEL[event.kind]}</span>
                <span className="min-w-0 flex-1 truncate text-fg">{event.title}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** "오늘" with the date and a link to the full today view. */
export function PhoneTodayTitle({ now }: { now: Date }) {
  return (
    <div className="flex items-end justify-between gap-3">
      <div>
        <h1
          id="phone-today-title"
          className="text-[28px] leading-[1.15] wght-600 text-fg"
          style={{ letterSpacing: "-0.03em" }}
        >
          오늘
        </h1>
        <p className="mt-0.5 text-[14px] text-fg-muted">{dateLabel.format(now)}</p>
      </div>
      <Link
        href="/dashboard/today"
        className="-mr-2 inline-flex min-h-11 items-center gap-1 px-2 text-[13px] wght-500 text-accent"
      >
        전체 보기 <ArrowUpRight aria-hidden size={14} />
      </Link>
    </div>
  );
}
