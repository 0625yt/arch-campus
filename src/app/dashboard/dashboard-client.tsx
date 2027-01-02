"use client";

import { BarChart3, CalendarPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { GpaSummary } from "@/lib/academic";
import type { CourseStepInput } from "@/lib/course-steps";
import type { EventView } from "@/lib/data/events";
import type { CourseListItem } from "@/lib/data/materials";
import type { SafetySignal } from "@/lib/data/semester-safety";
import { kstDateKey } from "@/lib/kst";
import type { MemorySummary } from "@/lib/memory-curve";
import type { StudyWorkspace } from "@/lib/study-plan";
import { buildTimetable } from "@/lib/timetable-grid";
import { CourseSheet } from "./course-sheet";
import { DayFlow } from "./day-flow";
import { DayTower } from "./day-tower";
import { DeadlinesCard } from "./deadlines-card";
import { EmptyTimetable } from "./empty-timetable";
import { buildExamFocus } from "./exam-focus";
import { ExamFocusRow } from "./exam-focus-row";
import styles from "./home.module.css";
import { buildDeadlines, deriveNowState, type NowState } from "./home-model";
import { DayHeader, HomeLinks } from "./home-parts";
import { MemoryCard } from "./memory-card";
import { NowCard } from "./now-card";
import { QuickCapture } from "./quick-capture";

/**
 * 대시보드 단일 타이머 — NowCard·DayFlow·DayTower가 같은 "지금"을 공유.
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
  weekEvents = events,
  initialNow,
  memory,
  todayReviewCount,
  progress = {},
  currentTerm = true,
  timetableImportHref = "/dashboard/calendar/import?kind=timetable",
  gradesHref = "/dashboard/grades",
  studyWorkspace = null,
}: {
  courses: CourseListItem[];
  hasTimetable: boolean;
  studentName?: string | null;
  signals?: SafetySignal[];
  /** Upcoming events, for the deadline card. */
  events: EventView[];
  /** Everything on the seven days the arches show, finished events included. */
  weekEvents?: EventView[];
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
  /** Exam study plans, for today's share of the nearest exam. */
  studyWorkspace?: StudyWorkspace | null;
}) {
  const [openCourse, setOpenCourse] = useState<CourseListItem | null>(null);
  const now = useNow(initialNow);

  // A new day needs its own events, also when the app was left open overnight.
  const router = useRouter();
  const newDay = kstDateKey(now) > kstDateKey(initialNow);
  useEffect(() => {
    if (newDay) router.refresh();
  }, [newDay, router]);

  // Another term's classes are not happening now; its timetable still counts as registered.
  const state = useMemo<NowState>(
    () => (currentTerm ? deriveNowState(courses, now) : { kind: "none" }),
    [courses, now, currentTerm],
  );
  const hasWeek = useMemo(
    () => buildTimetable(courses.filter((c) => c.category === "semester")).slots.length > 0,
    [courses],
  );
  const upcoming = useMemo(
    // Today's already sit in the arch above.
    () => buildDeadlines(events, now, 3, { afterToday: true }),
    [events, now],
  );
  const examFocus = useMemo(
    () => buildExamFocus(events, studyWorkspace, now),
    [events, studyWorkspace, now],
  );

  return (
    <>
      <div className={styles.home}>
        <DayHeader now={now} timetableBelow={hasWeek && currentTerm} />
        {hasWeek && (
          <DayTower
            courses={courses}
            events={weekEvents}
            now={now}
            currentTerm={currentTerm}
            onPickCourse={setOpenCourse}
          />
        )}
        <div className={styles.columns}>
          <div className={styles.column}>
            {examFocus && <ExamFocusRow focus={examFocus} />}
            <NowCard
              state={state}
              dueReviewCount={todayReviewCount ?? memory.totalDue}
              dueCourses={memory.dueCourses}
              hasTimetable={hasTimetable}
              timetableImportHref={timetableImportHref}
              courses={courses}
              progress={progress}
              studyOnly={hasWeek && currentTerm}
            />
            {/* The arch already holds today's events. */}
            {!(hasWeek && currentTerm) && <DayFlow courses={courses} events={events} now={now} />}
            <DeadlinesCard items={upcoming} />
          </div>

          <div className={styles.column}>
            {!hasWeek && (
              <div className="hidden min-w-0 lg:block">
                <EmptyTimetable importHref={timetableImportHref} />
              </div>
            )}
            <MemoryCard courses={memory.courses} />
            <div className="sm:hidden">
              <HomeLinks
                links={[
                  // Without a timetable the card above already asks for it.
                  ...(hasTimetable
                    ? [
                        {
                          href: timetableImportHref,
                          label: "시간표 수정",
                          icon: <CalendarPlus size={19} strokeWidth={2} />,
                        },
                      ]
                    : []),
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
