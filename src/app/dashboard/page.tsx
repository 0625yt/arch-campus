import { ArrowUpRight, BarChart3, CalendarPlus } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  academicTermKey,
  academicTermLabel,
  calculateGpa,
  compareAcademicTerms,
  inferAcademicTerm,
  isCourseInTerm,
  parseAcademicTermKey,
  recentAcademicTerms,
  type SemesterTerm,
} from "@/lib/academic";
import { tryGetOwnerId } from "@/lib/auth";
import { listCoursesGrouped } from "@/lib/data/materials";
import { getProfile } from "@/lib/data/profile";
import { getTodayOverview } from "@/lib/data/semester-safety";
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

  const [profile, grouped, today] = await Promise.all([
    getProfile(ownerId),
    listCoursesGrouped({ ownerId }),
    getTodayOverview(ownerId),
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
  const semesterGpa = calculateGpa(semesterCourses);
  const cumulativeGpa = calculateGpa(grouped.semester);

  return (
    <div className={`${styles.page} ${hasTimetable ? styles.fittedPage : ""}`}>
      <div className={styles.container}>
        <TopChrome
          terms={terms}
          selectedKey={selectedKey}
          hasTimetable={hasTimetable}
          timetableImportHref={timetableImportHref}
        />
        <div className={`flex min-h-0 flex-1 flex-col ${hasTimetable ? "sm:overflow-hidden" : ""}`}>
          <DashboardClient
            initialNow={today.now.toISOString()}
            courses={visibleCourses}
            hasTimetable={hasTimetable}
            studentName={profile?.displayName ?? null}
            signals={today.signals}
            events={today.events}
            semesterGpa={semesterGpa}
            cumulativeGpa={cumulativeGpa}
            semesterLabel={academicTermLabel(selected.year, selected.term)}
            currentTerm={currentTerm}
            timetableImportHref={timetableImportHref}
          />
        </div>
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
        <Link href="/dashboard/today" className={styles.todayLink}>
          오늘 할 일 <ArrowUpRight size={14} aria-hidden />
        </Link>
        <Link href="/dashboard/study/plans" className={styles.todayLink}>
          시험 준비실 <ArrowUpRight size={14} aria-hidden />
        </Link>
        <Link href={`/dashboard/grades?term=${selectedKey}`} className={styles.todayLink}>
          <BarChart3 size={14} aria-hidden /> 성적
        </Link>
      </div>
    </header>
  );
}
