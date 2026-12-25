"use client";

import Link from "next/link";
import { type CSSProperties, useMemo } from "react";
import tone from "@/components/class-block.module.css";
import { archHex } from "@/lib/course-arch";
import type { CourseListItem } from "@/lib/data/materials";
import { calendarDayHref } from "@/lib/format-event";
import { kstDateKey, kstDateKeyToIso, kstParts } from "@/lib/kst";
import { weekdayKoShort } from "@/lib/timetable-grid";
import { cn } from "@/lib/utils";
import { kstMinuteOfDay } from "./home-model";
import styles from "./week-timetable.module.css";
import { buildWeekGrid, WEEK_GRID } from "./week-timetable-model";

const DAY_MS = 86_400_000;

/** The whole week of classes at a glance, for screens without the wide timetable. */
export function WeekTimetable({
  courses,
  now,
  currentTerm = true,
  onPickCourse,
}: {
  courses: CourseListItem[];
  now: Date;
  /** Another term has no "today", so its columns carry no dates. */
  currentTerm?: boolean;
  onPickCourse: (course: CourseListItem) => void;
}) {
  const today = kstParts(now).weekday;
  const grid = useMemo(() => buildWeekGrid(courses, today), [courses, today]);
  if (!grid) return null;

  const { columns, hourStart, hourEnd, hourHeight } = grid;
  const noon = new Date(kstDateKeyToIso(kstDateKey(now), "12:00")).getTime();
  const nowMinute = kstMinuteOfDay(now);
  const y = (minute: number) => ((minute - hourStart * 60) / 60) * hourHeight;
  const hours = Array.from({ length: hourEnd - hourStart + 1 }, (_, i) => hourStart + i);
  const showNow = currentTerm && nowMinute >= hourStart * 60 && nowMinute <= hourEnd * 60;

  return (
    <section
      className={styles.timetable}
      aria-label="이번 주 시간표"
      style={{ "--gutter": `${WEEK_GRID.gutter}px`, "--columns": columns.length } as CSSProperties}
    >
      <div className={styles.head}>
        {columns.map(({ weekday, offset }) => {
          const name = weekdayKoShort(weekday);
          if (!currentTerm) {
            return (
              <span key={weekday} className={styles.day}>
                {name}
              </span>
            );
          }
          const date = new Date(noon + offset * DAY_MS);
          const { month, day } = kstParts(date);
          return (
            <Link
              key={weekday}
              href={calendarDayHref(date)}
              className={styles.day}
              aria-current={offset === 0 ? "date" : undefined}
              aria-label={`${month}월 ${day}일 ${name}요일 일정`}
            >
              {name}
              <b>{day}</b>
            </Link>
          );
        })}
      </div>

      <div className={styles.body} style={{ height: y(hourEnd * 60) }}>
        {hours.map((hour) => (
          <span key={hour} className={styles.hour} style={{ top: y(hour * 60) }} aria-hidden="true">
            {hour}
          </span>
        ))}
        {columns.map(({ weekday, offset, blocks }) => {
          const isToday = currentTerm && offset === 0;
          const inClass = blocks.some(
            ({ course: { slot } }) => nowMinute >= slot.startMinute && nowMinute < slot.endMinute,
          );
          return (
            <ul
              key={weekday}
              className={styles.column}
              aria-label={`${weekdayKoShort(weekday)}요일 수업`}
            >
              {isToday && showNow && !inClass && (
                <li aria-hidden="true" className={styles.nowLine} style={{ top: y(nowMinute) }} />
              )}
              {blocks.map(({ course, lane, laneCount }) => {
                const { slot, location } = course;
                const current =
                  isToday && nowMinute >= slot.startMinute && nowMinute < slot.endMinute;
                const past =
                  currentTerm && (offset < 0 || (isToday && nowMinute >= slot.endMinute));
                return (
                  <li
                    key={`${course.courseId}-${slot.startMinute}`}
                    style={{
                      top: y(slot.startMinute),
                      height: y(slot.endMinute) - y(slot.startMinute),
                      left: `${(lane / laneCount) * 100}%`,
                      width: `${100 / laneCount}%`,
                    }}
                  >
                    <button
                      type="button"
                      className={cn(tone.block, styles.block)}
                      data-current={current || undefined}
                      data-past={past || undefined}
                      data-narrow={laneCount > 1 || undefined}
                      style={{ "--c": archHex(course.courseName, course.color) } as CSSProperties}
                      onClick={() => {
                        const picked = courses.find((c) => c.id === course.courseId);
                        if (picked) onPickCourse(picked);
                      }}
                      aria-label={[
                        course.courseName,
                        `${slot.startLabel}부터 ${slot.endLabel}까지`,
                        location,
                        current && "지금 수업",
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    >
                      <span className={styles.text}>
                        <span className={styles.name}>{course.courseName}</span>
                        {/* Side-by-side classes only have room for the name. */}
                        {location && laneCount === 1 && (
                          <span className={styles.room}>{location}</span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          );
        })}
      </div>
    </section>
  );
}
