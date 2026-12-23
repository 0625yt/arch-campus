"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { GpaSummary } from "@/lib/academic";
import type { EventView } from "@/lib/data/events";
import type { CourseListItem } from "@/lib/data/materials";
import type { SafetySignal } from "@/lib/data/semester-safety";
import type { MemorySummary } from "@/lib/memory-curve";
import { CourseSheet } from "./course-sheet";
import { DayFlow } from "./day-flow";
import { DeadlinesCard } from "./deadlines-card";
import { buildDeadlines, deriveNowState, type SkyScene, skySceneFor } from "./home-model";
import { HomeSky } from "./home-sky";
import { MemoryCard } from "./memory-card";
import { NowCard } from "./now-card";
import { QuickCapture } from "./quick-capture";
import { TimetableHero } from "./timetable-hero";

/**
 * 대시보드 단일 타이머 — NowCard·DayFlow·TimetableHero가 같은 "지금"을 공유.
 */
function useNow(initialNow: string): Date {
  const [now, setNow] = useState(() => new Date(initialNow));
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

const dateLabel = new Intl.DateTimeFormat("ko-KR", {
  month: "long",
  day: "numeric",
  weekday: "long",
  timeZone: "Asia/Seoul",
});
const clockLabel = new Intl.DateTimeFormat("ko-KR", {
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: "Asia/Seoul",
});

/** Moves the soft highlight of the glass card under the pointer to the pointer. */
function trackPointer(event: React.PointerEvent<HTMLElement>) {
  const card = (event.target as HTMLElement).closest<HTMLElement>(".home-glass");
  if (!card) return;
  const rect = card.getBoundingClientRect();
  card.style.setProperty("--mx", `${event.clientX - rect.left}px`);
  card.style.setProperty("--my", `${event.clientY - rect.top}px`);
}

export function DashboardClient({
  courses,
  hasTimetable,
  events,
  initialNow,
  memory,
  todayReviewCount,
  currentTerm = true,
  timetableImportHref = "/dashboard/calendar/import?kind=timetable",
}: {
  courses: CourseListItem[];
  hasTimetable: boolean;
  studentName?: string | null;
  signals?: SafetySignal[];
  events: EventView[];
  initialNow: string;
  semesterGpa?: GpaSummary;
  cumulativeGpa?: GpaSummary;
  semesterLabel?: string;
  memory: MemorySummary;
  /** Questions in today's review; falls back to the due cards when it could not load. */
  todayReviewCount?: number;
  currentTerm?: boolean;
  timetableImportHref?: string;
}) {
  const [openCourse, setOpenCourse] = useState<CourseListItem | null>(null);
  const now = useNow(initialNow);

  const scene: SkyScene = useMemo(
    () => skySceneFor(deriveNowState(courses, now), now),
    [courses, now],
  );
  const deadlines = useMemo(() => buildDeadlines(events, now), [events, now]);

  return (
    <>
      <div className="relative isolate flex-1" onPointerMove={trackPointer}>
        <HomeSky scene={scene} />
        <div className="relative z-[2] grid min-w-0 gap-3.5 lg:gap-[18px]">
          <header className="flex items-end justify-between gap-3 px-2 pt-1 sm:pt-3">
            <div>
              <p className="text-[14px] wght-500 text-fg-muted">{dateLabel.format(now)}</p>
              <h1 className="mt-0.5 text-[clamp(32px,8vw,44px)] leading-[1.05] wght-600 tracking-[-0.03em]">
                오늘
              </h1>
            </div>
            <div className="flex items-center gap-2 pb-1.5">
              <Link
                href="/dashboard/today"
                className="inline-flex min-h-11 items-center px-2 text-[13px] wght-500 text-accent"
              >
                전체 보기
              </Link>
              <span className="whitespace-nowrap text-[15px] wght-600 tabular-nums text-fg-muted">
                {clockLabel.format(now)}
              </span>
            </div>
          </header>

          <div className="grid min-w-0 gap-3.5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-start lg:gap-[18px]">
            <div className="grid min-w-0 content-start gap-3.5 lg:gap-[18px]">
              <NowCard
                courses={courses}
                now={now}
                dueReviewCount={todayReviewCount ?? memory.totalDue}
                dueCourses={memory.dueCourses}
                hasTimetable={hasTimetable && currentTerm}
                timetableImportHref={timetableImportHref}
              />
              <QuickCapture courses={courses} />
              <DayFlow courses={courses} events={events} now={now} />
              <DeadlinesCard items={deadlines} />
            </div>

            <div className="grid min-w-0 content-start gap-3.5 lg:gap-[18px]">
              <div className="hidden h-[min(640px,calc(100vh-220px))] min-h-[480px] min-w-0 flex-col overflow-hidden lg:flex">
                <TimetableHero
                  courses={courses}
                  now={now}
                  onPickCourse={setOpenCourse}
                  currentTerm={currentTerm}
                  timetableImportHref={timetableImportHref}
                />
              </div>
              <MemoryCard courses={memory.courses} />
            </div>
          </div>
        </div>
      </div>

      {/* Outside the isolated sky wrapper so the sheet stacks above the top bars. */}
      <CourseSheet course={openCourse} onClose={() => setOpenCourse(null)} />
    </>
  );
}
