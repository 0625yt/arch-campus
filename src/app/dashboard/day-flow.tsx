"use client";

import { BookOpen, CalendarDays, FileText, GraduationCap, Presentation } from "lucide-react";
import Link from "next/link";
import { type CSSProperties, type ReactNode, useMemo } from "react";
import { courseHex } from "@/lib/course-palette";
import type { EventView } from "@/lib/data/events";
import type { CourseListItem } from "@/lib/data/materials";
import styles from "./home.module.css";
import { buildDayFlow, type FlowRow, kstMinuteOfDay } from "./home-model";

const ICON: Partial<Record<EventView["kind"], typeof BookOpen>> = {
  class: BookOpen,
  exam: GraduationCap,
  assignment: FileText,
  presentation: Presentation,
};

const tint = (row: FlowRow) =>
  ({ "--c": courseHex(row.courseName ?? row.title, row.color) }) as CSSProperties;

/** Today in two layers: one strip for the shape of the day, then the list with the details. */
export function DayFlow({
  courses,
  events,
  now,
  children,
}: {
  courses: CourseListItem[];
  events: EventView[];
  now: Date;
  /** The "write it down" field, which adds to this list. */
  children?: ReactNode;
}) {
  const rows = useMemo(() => buildDayFlow(courses, events, now), [courses, events, now]);
  const items = rows.filter((row) => row.type !== "now");

  return (
    <section aria-labelledby="day-flow-title">
      <div className={styles.sectionHead}>
        <h2 id="day-flow-title" className={styles.sectionTitle}>
          오늘 일정
        </h2>
        <Link href="/dashboard/today" className={styles.sectionLink}>
          전체 보기
        </Link>
      </div>
      <DayStrip rows={items} nowMinute={kstMinuteOfDay(now)} />
      {items.length === 0 ? (
        <p className={styles.empty}>오늘은 수업과 마감이 없어요</p>
      ) : (
        <ol aria-label="오늘 수업과 마감" className={styles.rows}>
          {items.map((row) => (
            <FlowItem key={row.key} row={row} />
          ))}
        </ol>
      )}
      {children}
    </section>
  );
}

function DayStrip({ rows, nowMinute }: { rows: FlowRow[]; nowMinute: number }) {
  const timed = rows.filter((row) => row.startMinute >= 0 && row.type !== "free");
  if (timed.length === 0) return null;
  const from = Math.floor(Math.min(9 * 60, nowMinute, ...timed.map((r) => r.startMinute)) / 60);
  const to = Math.min(
    24,
    Math.ceil(Math.max(18 * 60, nowMinute + 30, ...timed.map((r) => r.endMinute)) / 60),
  );
  const at = (minute: number) => ((minute - from * 60) / ((to - from) * 60)) * 100;
  const step = to - from > 12 ? 4 : 3;
  const hours = [];
  for (let hour = from + 1; hour < to; hour++) if (hour % step === 0) hours.push(hour);

  return (
    <div className={styles.strip} aria-hidden="true">
      <div className={styles.track}>
        <span className={styles.passed} style={{ width: `${at(nowMinute)}%` }} />
        {timed.map((row) => {
          const due = row.endMinute <= row.startMinute;
          return (
            <span
              key={row.key}
              className={styles.block}
              data-due={due || undefined}
              data-past={row.past || undefined}
              style={{
                ...tint(row),
                left: `${at(row.startMinute)}%`,
                width: due ? undefined : `${at(row.endMinute) - at(row.startMinute)}%`,
              }}
            />
          );
        })}
      </div>
      <span className={styles.handle} style={{ left: `${at(nowMinute)}%` }} />
      {hours.map((hour) => (
        <span key={hour} className={styles.hour} style={{ left: `${at(hour * 60)}%` }}>
          {hour}시
        </span>
      ))}
    </div>
  );
}

function FlowItem({ row }: { row: FlowRow }) {
  if (row.type === "free") {
    if (row.past) return null;
    return (
      <li className={styles.gapRow} data-now={row.current || undefined}>
        {row.title}
      </li>
    );
  }
  const Icon = (row.kind && ICON[row.kind]) || CalendarDays;
  const body = (
    <>
      <span className={styles.tile} style={tint(row)} aria-hidden="true">
        <Icon size={22} strokeWidth={2.1} />
      </span>
      <span className="min-w-0">
        <span className={styles.rowTitle}>{row.title}</span>
        {row.detail && !row.past && <span className={styles.rowSub}>{row.detail}</span>}
        {row.past && <span className={styles.rowSub}>끝났어요</span>}
      </span>
      <span className={styles.rowEnd}>{row.time}</span>
    </>
  );
  return (
    <li className={row.past ? styles.past : undefined}>
      {row.href ? (
        <Link href={row.href} className={styles.row}>
          {body}
        </Link>
      ) : (
        <div className={styles.row}>{body}</div>
      )}
    </li>
  );
}
