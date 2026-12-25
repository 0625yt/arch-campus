"use client";

import { useEffect, useMemo, useState } from "react";
import type { GpaSummary } from "@/lib/academic";
import type { EventView } from "@/lib/data/events";
import type { CourseListItem } from "@/lib/data/materials";
import type { SafetySignal } from "@/lib/data/semester-safety";
import type { MemorySummary } from "@/lib/memory-curve";
import { CourseSheet } from "./course-sheet";
import { DayFlow } from "./day-flow";
import { DeadlinesCard } from "./deadlines-card";
import styles from "./home.module.css";
import {
  buildDeadlines,
  deriveNowState,
  type SkyScene,
  skySceneFor,
  todaySlots,
} from "./home-model";
import { HomeSky } from "./home-sky";
import { MemoryCard } from "./memory-card";
import { NowCard, nowHeadline } from "./now-card";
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

  const state = useMemo(() => deriveNowState(courses, now), [courses, now]);
  const scene: SkyScene = skySceneFor(state, now);
  const deadlines = useMemo(() => buildDeadlines(events, now, 4), [events, now]);
  const dueToday = deadlines.find((item) => item.days === 0);
  const headline = nowHeadline(state, {
    hasTimetable: hasTimetable && currentTerm,
    hadClass: todaySlots(courses, now).length > 0,
    dueToday,
  });

  return (
    <>
      <div className={`relative isolate flex-1`} data-home="">
        <HomeSky scene={scene} />
        <div className={`relative z-[2] ${styles.home}`}>
          <header className={styles.headline}>
            <p className={styles.date}>{dateLabel.format(now)}</p>
            <h1 className={styles.title}>{headline.title}</h1>
            {headline.lead && <p className={styles.lead}>{headline.lead}</p>}
          </header>

          <div className={styles.columns}>
            <div className={styles.column}>
              <NowCard
                state={state}
                dueReviewCount={todayReviewCount ?? memory.totalDue}
                dueCourses={memory.dueCourses}
                hasTimetable={hasTimetable && currentTerm}
                timetableImportHref={timetableImportHref}
              />
              <DayFlow courses={courses} events={events} now={now}>
                <QuickCapture courses={courses} />
              </DayFlow>
              {/* Today's deadlines already sit in the list above. */}
              <DeadlinesCard items={deadlines.filter((item) => item.days > 0).slice(0, 3)} />
            </div>

            <div className={styles.column}>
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
