"use client";

import { type CSSProperties, useMemo, useState } from "react";
import { archHex, archTone, keyStone } from "@/lib/course-arch";
import type { CourseListItem } from "@/lib/data/materials";
import { kstDateKey, kstDateKeyToIso, kstParts, kstTimeLabel } from "@/lib/kst";
import { type Weekday, weekdayKoShort } from "@/lib/timetable-grid";
import { kstMinuteOfDay } from "./home-model";
import styles from "./week-timetable.module.css";
import { buildWeekGrid, WEEK_GRID } from "./week-timetable-model";

const DAY_MS = 86_400_000;

/**
 * The week as a wall of stones, cut from the same clay as the arches. A class that is over turns
 * plain; one day stands open with times and rooms.
 */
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
  const [picked, setPicked] = useState<Weekday | null>(null);
  if (!grid) return null;

  const { columns, hourStart, hourEnd, hourHeight } = grid;
  // Another term may not have the day that was open.
  const open = picked && columns.some((c) => c.weekday === picked) ? picked : grid.focus;
  const noon = new Date(kstDateKeyToIso(kstDateKey(now), "12:00")).getTime();
  const nowMinute = kstMinuteOfDay(now);
  /** Distances are in hours; the stylesheet turns them into pixels. */
  const at = (minute: number) => (minute - hourStart * 60) / 60;
  const hours = Array.from({ length: hourEnd - hourStart + 1 }, (_, i) => hourStart + i);
  const showNow =
    currentTerm &&
    columns.some((c) => c.offset === 0) &&
    nowMinute >= hourStart * 60 &&
    nowMinute <= hourEnd * 60;
  const nowLabel = kstTimeLabel(now);

  return (
    <section
      className={styles.timetable}
      data-many={columns.length > 5 || undefined}
      aria-label="이번 주 시간표"
      style={
        {
          "--gutter": `${WEEK_GRID.gutter}px`,
          "--days": columns
            .map(({ weekday }) => `minmax(0, ${weekday === open ? WEEK_GRID.open : 1}fr)`)
            .join(" "),
          "--hour-min": `${hourHeight}px`,
          "--hours": hourEnd - hourStart,
        } as CSSProperties
      }
    >
      <div className={styles.head}>
        {columns.map(({ weekday, offset }) => {
          const name = weekdayKoShort(weekday);
          const { month, day } = kstParts(new Date(noon + offset * DAY_MS));
          return (
            <button
              key={weekday}
              type="button"
              className={styles.day}
              aria-current={currentTerm && offset === 0 ? "date" : undefined}
              aria-pressed={weekday === open}
              aria-label={currentTerm ? `${month}월 ${day}일 ${name}요일` : `${name}요일`}
              onClick={() => setPicked(weekday)}
            >
              {name}
              {currentTerm && <b>{day}</b>}
            </button>
          );
        })}
      </div>

      <div className={styles.body}>
        {hours.map((hour) => (
          <span
            key={hour}
            className={styles.hour}
            // The clock takes the place of an hour it would touch.
            hidden={showNow && Math.abs(hour * 60 - nowMinute) < 18}
            style={{ "--at": hour - hourStart } as CSSProperties}
            aria-hidden="true"
          >
            {hour}
          </span>
        ))}
        {showNow && (
          <time
            className={styles.clock}
            dateTime={nowLabel}
            style={{ "--at": at(nowMinute) } as CSSProperties}
          >
            <span className="sr-only">현재 시각 </span>
            {nowLabel}
          </time>
        )}
        {columns.map(({ weekday, offset, blocks }) => {
          const isToday = currentTerm && offset === 0;
          const isOpen = weekday === open;
          return (
            <ul
              key={weekday}
              className={styles.column}
              aria-label={`${weekdayKoShort(weekday)}요일 수업`}
            >
              {blocks.map(({ course, lane, laneCount }) => {
                const { slot, location } = course;
                const current =
                  isToday && nowMinute >= slot.startMinute && nowMinute < slot.endMinute;
                const past =
                  currentTerm && (offset < 0 || (isToday && nowMinute >= slot.endMinute));
                const stone = archTone(course.courseName, course.color);
                return (
                  <li
                    key={`${course.courseId}-${slot.startMinute}`}
                    style={
                      {
                        "--at": at(slot.startMinute),
                        "--long": (slot.endMinute - slot.startMinute) / 60,
                        left: `${(lane / laneCount) * 100}%`,
                        width: `${100 / laneCount}%`,
                      } as CSSProperties
                    }
                  >
                    <button
                      type="button"
                      className={styles.block}
                      data-past={past || undefined}
                      data-light={stone !== "blue" || undefined}
                      data-open={isOpen || undefined}
                      data-narrow={laneCount > 1 || undefined}
                      style={
                        {
                          "--c": archHex(course.courseName, course.color),
                          "--key": `url(${keyStone(stone)})`,
                        } as CSSProperties
                      }
                      onClick={() => {
                        const match = courses.find((c) => c.id === course.courseId);
                        if (match) onPickCourse(match);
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
                        {isOpen && laneCount === 1 && (
                          <>
                            <span className={styles.meta}>
                              {slot.startLabel}
                              <span className={styles.end}>~{slot.endLabel}</span>
                            </span>
                            {location && <span className={styles.meta}>{location}</span>}
                          </>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
              {isToday && showNow && (
                <li
                  aria-hidden="true"
                  data-now-line
                  className={styles.nowLine}
                  style={{ "--at": at(nowMinute) } as CSSProperties}
                />
              )}
            </ul>
          );
        })}
      </div>
    </section>
  );
}
