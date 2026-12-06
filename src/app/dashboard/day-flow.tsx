"use client";

import Link from "next/link";
import { useMemo } from "react";
import type { EventView } from "@/lib/data/events";
import type { CourseListItem } from "@/lib/data/materials";
import { buildDayFlow, type FlowRow } from "./home-model";

/** Today as one vertical list: classes, deadlines, free gaps and a red "now" line. */
export function DayFlow({
  courses,
  events,
  now,
}: {
  courses: CourseListItem[];
  events: EventView[];
  now: Date;
}) {
  const rows = useMemo(() => buildDayFlow(courses, events, now), [courses, events, now]);

  return (
    <section
      aria-labelledby="day-flow-title"
      className="glass-card home-glass px-[18px] pt-[18px] pb-2"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h3 id="day-flow-title" className="text-[18px] wght-600 tracking-[-0.015em]">
          오늘 흐름
        </h3>
        <Link
          href="/dashboard/today"
          className="inline-flex min-h-11 items-center text-[13px] wght-500 text-accent"
        >
          전체 보기
        </Link>
      </div>
      {rows.length === 0 ? (
        <p className="pt-1 pb-4 text-[15px] text-fg-muted">오늘은 수업과 마감이 없어요</p>
      ) : (
        <ol aria-label="오늘 수업과 마감" className="m-0 list-none p-0">
          {rows.map((row) => (
            <FlowItem key={row.key} row={row} />
          ))}
        </ol>
      )}
    </section>
  );
}

function FlowItem({ row }: { row: FlowRow }) {
  if (row.type === "now") {
    return (
      <li aria-label="지금" className="grid grid-cols-[56px_minmax(0,1fr)] items-center gap-3">
        <span className="whitespace-nowrap text-[14px] wght-600 tabular-nums text-[#E0182D]">
          지금
        </span>
        <span aria-hidden className="h-0.5 rounded-full bg-[#E0182D]" />
      </li>
    );
  }

  const isFree = row.type === "free";
  const isClassNow = row.current && row.type !== "free";
  const body = (
    <>
      <span className="block break-keep text-[16px] leading-[1.35] wght-500 [overflow-wrap:anywhere]">
        {row.title}
      </span>
      {row.detail && (
        <span
          className={`mt-0.5 block break-keep text-[13px] [overflow-wrap:anywhere] ${isClassNow ? "text-on-accent/80" : "text-fg-muted"}`}
        >
          {row.detail}
        </span>
      )}
    </>
  );

  const box = isFree
    ? `rounded-2xl border-[1.5px] px-3 py-2.5 text-accent ${row.current ? "border-solid border-accent bg-accent-soft" : "border-dashed border-accent/45"}`
    : isClassNow
      ? "rounded-2xl bg-accent px-3 py-2.5 text-on-accent shadow-[0_10px_24px_-14px_rgb(29_78_216/0.8)]"
      : "py-2.5";

  return (
    <li
      className={`grid min-h-11 grid-cols-[56px_minmax(0,1fr)] gap-3 py-1.5 ${row.past ? "opacity-45" : ""}`}
    >
      <span
        className={`whitespace-nowrap pt-3 text-[14px] wght-600 tabular-nums ${row.current ? "text-[#E0182D]" : "text-fg-muted"}`}
      >
        {row.time}
      </span>
      {row.href && !isFree ? (
        <Link href={row.href} className={`block min-h-11 min-w-0 ${box}`}>
          {body}
        </Link>
      ) : (
        <div className={`min-h-11 min-w-0 ${box} ${isFree ? "flex items-center" : ""}`}>{body}</div>
      )}
    </li>
  );
}
