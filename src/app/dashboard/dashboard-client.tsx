"use client";

import { BarChart3, CalendarPlus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { GpaSummary } from "@/lib/academic";
import type { CourseStepInput } from "@/lib/course-steps";
import type { EventView } from "@/lib/data/events";
import type { CourseListItem } from "@/lib/data/materials";
import type { SafetySignal } from "@/lib/data/semester-safety";
import type { MemorySummary } from "@/lib/memory-curve";
import { CourseSheet } from "./course-sheet";
import { DayFlow } from "./day-flow";
import { DeadlinesCard } from "./deadlines-card";
import { EmptyTimetable } from "./empty-timetable";
import styles from "./home.module.css";
import { buildDeadlines, deriveNowState } from "./home-model";
import { DayHeader, HomeLinks } from "./home-parts";
import { MemoryCard } from "./memory-card";
import { NowCard } from "./now-card";
import { QuickCapture } from "./quick-capture";
import { WeekTimetable } from "./week-timetable";
import { buildWeekGrid } from "./week-timetable-model";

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

export function DashboardClient({
  courses,
  hasTimetable,
  events,
  initialNow,
  memory,
  todayReviewCount,
  progress = {},
  currentTerm = true,
  timetableImportHref = "/dashboard/calendar/import?kind=timetable",
  gradesHref = "/dashboard/grades",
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
  /** Per-course study counts, for the arches. */
  progress?: Record<string, CourseStepInput>;
  currentTerm?: boolean;
  timetableImportHref?: string;
  gradesHref?: string;
}) {
  const [openCourse, setOpenCourse] = useState<CourseListItem | null>(null);
  const now = useNow(initialNow);

  const state = useMemo(() => deriveNowState(courses, now), [courses, now]);
  const hasWeek = useMemo(() => buildWeekGrid(courses, 0) !== null, [courses]);
  const upcoming = useMemo(
    () =>
      buildDeadlines(events, now, 6)
        .filter((item) => item.days > 0) // Today's already sit in the list above.
        .slice(0, 3),
    [events, now],
  );

  return (
    <>
      <div className={styles.home}>
        <DayHeader now={now} timetableBelow={hasWeek && currentTerm} />
        <div className={styles.columns}>
          <div className={styles.column}>
            <NowCard
              state={state}
              dueReviewCount={todayReviewCount ?? memory.totalDue}
              dueCourses={memory.dueCourses}
              hasTimetable={hasTimetable && currentTerm}
              timetableImportHref={timetableImportHref}
              courses={courses}
              progress={progress}
            >
              {hasWeek && (
                <div className="lg:hidden">
                  <WeekTimetable
                    courses={courses}
                    now={now}
                    currentTerm={currentTerm}
                    onPickCourse={setOpenCourse}
                  />
                </div>
              )}
            </NowCard>
            <DayFlow courses={courses} events={events} now={now} />
            <DeadlinesCard items={upcoming} />
          </div>

          <div className={styles.column}>
            <div className="hidden min-w-0 lg:block">
              {hasWeek ? (
                <WeekTimetable
                  courses={courses}
                  now={now}
                  currentTerm={currentTerm}
                  onPickCourse={setOpenCourse}
                />
              ) : (
                <EmptyTimetable importHref={timetableImportHref} />
              )}
            </div>
            <MemoryCard courses={memory.courses} />
            <div className="sm:hidden">
              <HomeLinks
                links={[
                  {
                    href: timetableImportHref,
                    label: hasTimetable ? "시간표 수정" : "시간표 등록",
                    icon: <CalendarPlus size={19} strokeWidth={2} />,
                  },
                  {
                    href: gradesHref,
                    label: "성적",
                    icon: <BarChart3 size={19} strokeWidth={2} />,
                  },
                ]}
              />
            </div>
          </div>
        </div>
        <QuickCapture courses={courses} />
      </div>

      {/* Outside the page wrapper so the sheet stacks above the top bars. */}
      <CourseSheet course={openCourse} onClose={() => setOpenCourse(null)} />
    </>
  );
}
