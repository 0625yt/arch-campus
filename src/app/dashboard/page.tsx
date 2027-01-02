import { BarChart3, CalendarPlus, ChevronRight } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  academicTermKey,
  compareAcademicTerms,
  inferAcademicTerm,
  isCourseInTerm,
  parseAcademicTermKey,
  recentAcademicTerms,
  type SemesterTerm,
} from "@/lib/academic";
import { tryGetOwnerId } from "@/lib/auth";
import { loadDailyReview } from "@/lib/data/daily-review";
import { listCoursesGrouped } from "@/lib/data/materials";
import { getCourseMemory } from "@/lib/data/reviews";
import { getTodayOverview } from "@/lib/data/semester-safety";
import { getStudyWorkspace } from "@/lib/data/study-plans";
import { getStudyProgress } from "@/lib/data/study-progress";
import type { MemorySummary } from "@/lib/memory-curve";
import { buildTimetable } from "@/lib/timetable-grid";
import styles from "./campus.module.css";
import { DashboardClient } from "./dashboard-client";
import { SemesterSwitcher } from "./semester-switcher";

export const dynamic = "force-dynamic";

/** Fit registered timetables to the workspace; let first-use guidance scroll naturally. */
export default async function DashboardHomePage({
  searchParams,
}: {
  searchParams: Promise<{ term?: string }>;
}) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");

  const emptyMemory: MemorySummary = { courses: [], totalCards: 0, totalDue: 0 };
  const memoryRead = getCourseMemory(ownerId).catch(() => emptyMemory);
  const [grouped, today, memory, dailyReview, progress, studyWorkspace] = await Promise.all([
    listCoursesGrouped({ ownerId }),
    getTodayOverview(ownerId),
    memoryRead,
    loadDailyReview(ownerId).catch(() => null),
    getStudyProgress(ownerId, memoryRead).catch(() => ({})),
    getStudyWorkspace(ownerId).catch(() => null),
  ]);

  const inferred = inferAcademicTerm();
  const requested = parseAcademicTermKey((await searchParams).term);
  const selected = requested ?? inferred;
  const selectedKey = academicTermKey(selected.year, selected.term);
  const currentTerm = selectedKey === academicTermKey(inferred.year, inferred.term);
  const timetableImportHref = `/dashboard/calendar/import?kind=timetable&term=${selectedKey}`;
  const semesterCourses = grouped.semester.filter((course) =>
    isCourseInTerm(course, selected.year, selected.term),
  );
  const termMap = new Map<string, { year: number; term: SemesterTerm }>();
  for (const value of [...recentAcademicTerms(), inferred, selected]) {
    termMap.set(academicTermKey(value.year, value.term), value);
  }
  for (const course of grouped.semester) {
    if (!course.semesterYear || !course.semesterTerm) continue;
    const value = { year: course.semesterYear, term: course.semesterTerm };
    termMap.set(academicTermKey(value.year, value.term), value);
  }
  const terms = [...termMap.values()].sort(compareAcademicTerms);
  const visibleCourses = [...semesterCourses, ...grouped.personal];
  const hasTimetable = buildTimetable(semesterCourses).slots.length > 0;

  return (
    <div className={styles.page}>
      <div className={styles.container}>
        <TopChrome
          terms={terms}
          selectedKey={selectedKey}
          hasTimetable={hasTimetable}
          timetableImportHref={timetableImportHref}
        />
        <DashboardClient
          initialNow={today.now.toISOString()}
          courses={visibleCourses}
          hasTimetable={hasTimetable}
          events={today.homeEvents}
          weekEvents={today.weekEvents}
          memory={memory}
          progress={progress}
          currentTerm={currentTerm}
          timetableImportHref={timetableImportHref}
          todayReviewCount={dailyReview?.total}
          gradesHref={`/dashboard/grades?term=${selectedKey}`}
          studyWorkspace={currentTerm ? studyWorkspace : null}
        />
      </div>
    </div>
  );
}

/* 상단 chrome — 학기 + 시간표 업로드 진입. */
function TopChrome({
  terms,
  selectedKey,
  hasTimetable,
  timetableImportHref,
}: {
  terms: Array<{ year: number; term: SemesterTerm }>;
  selectedKey: string;
  hasTimetable: boolean;
  timetableImportHref: string;
}) {
  return (
    <header className={styles.topline}>
      <SemesterSwitcher terms={terms} selectedKey={selectedKey} />
      <Link href={timetableImportHref} className={styles.editTimetable}>
        <CalendarPlus size={15} aria-hidden />
        {hasTimetable ? "시간표 수정" : "시간표 등록"}
      </Link>
      <div className={styles.topActions}>
        <Link href="/dashboard/study/plans" className={styles.todayLink}>
          시험 준비실 <ChevronRight size={14} aria-hidden />
        </Link>
        <Link href={`/dashboard/grades?term=${selectedKey}`} className={styles.todayLink}>
          <BarChart3 size={14} aria-hidden /> 성적
        </Link>
      </div>
    </header>
  );
}
