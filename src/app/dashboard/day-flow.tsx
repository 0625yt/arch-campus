"use client";

import { CalendarDays, FileText, GraduationCap, Presentation } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { GlyphTile } from "@/components/group";
import ui from "@/components/group.module.css";
import type { EventView } from "@/lib/data/events";
import type { CourseListItem } from "@/lib/data/materials";
import { buildDayFlow, type FlowRow } from "./home-model";

const ICON: Partial<Record<EventView["kind"], typeof FileText>> = {
  exam: GraduationCap,
  assignment: FileText,
  presentation: Presentation,
};

/** Today's deadlines and events. Classes are in the timetable, so they are not repeated here. */
export function DayFlow({
  courses,
  events,
  now,
}: {
  courses: CourseListItem[];
  events: EventView[];
  now: Date;
}) {
  const items = useMemo(
    () => buildDayFlow(courses, events, now).filter((row) => row.type === "event"),
    [courses, events, now],
  );

  if (items.length === 0) return null;
  return (
    <section aria-labelledby="day-flow-title">
      <div className={ui.caption}>
        <h2 id="day-flow-title">오늘 일정</h2>
        <Link href="/dashboard/today">전체 보기</Link>
      </div>
      <ol aria-label="오늘 일정과 마감" className={ui.group}>
        {items.map((row) => (
          <FlowItem key={row.key} row={row} />
        ))}
      </ol>
    </section>
  );
}

function FlowItem({ row }: { row: FlowRow }) {
  const Icon = (row.kind && ICON[row.kind]) || CalendarDays;
  const body = (
    <>
      <GlyphTile>
        <Icon size={19} strokeWidth={2} />
      </GlyphTile>
      <span className="min-w-0">
        <span className={ui.rowTitle}>{row.title}</span>
        {row.detail && <span className={ui.rowSub}>{row.detail}</span>}
      </span>
      <span className={ui.rowEnd} data-now={row.current || undefined}>
        {row.time}
      </span>
    </>
  );
  return (
    <li className={row.past ? ui.past : undefined}>
      {row.href ? (
        <Link href={row.href} className={ui.row}>
          {body}
        </Link>
      ) : (
        <div className={ui.row}>{body}</div>
      )}
    </li>
  );
}
