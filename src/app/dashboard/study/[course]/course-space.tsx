import { ClipboardList, Mic, PencilLine, RotateCcw } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { AppleShell } from "@/components/apple-shell";
import ui from "@/components/group.module.css";
import { BackLink } from "@/components/page-header";
import { academicTermKey } from "@/lib/academic";
import { archButton, archStage, archTone } from "@/lib/course-arch";
import { type CourseStepInput, deriveCourseSteps } from "@/lib/course-steps";
import type { getCourseByRouteKey } from "@/lib/data/materials";
import type { getCourseSafetyDetail } from "@/lib/data/semester-safety";
import { kstDateKey } from "@/lib/kst";
import { matchesStudyPeriod, type StudyPeriodView, studyPeriodLabels } from "@/lib/study-period";
import { scheduleSummary } from "@/lib/timetable-grid";
import styles from "./course.module.css";
import { CourseTower } from "./course-tower";
import { MaterialsGrid } from "./materials-grid";
import { UploadZone } from "./upload-zone";

export type Course = NonNullable<Awaited<ReturnType<typeof getCourseByRouteKey>>>;
export type CourseSafety = Awaited<ReturnType<typeof getCourseSafetyDetail>>;

/**
 * Course detail: one hero ("지금 할 것" with the four study steps), adding material
 * right inside the course, and the material list. Shared by the page and the dev preview.
 */
export function CourseSpace({
  course,
  safety,
  progress,
  period,
  moveTargets,
}: {
  course: Course;
  safety: CourseSafety;
  progress: CourseStepInput;
  period: StudyPeriodView;
  moveTargets: { id: string; name: string }[];
}) {
  const visibleMaterials = course.materials.filter((material) =>
    matchesStudyPeriod(period, material.period),
  );
  const dotColor = course.color ?? "#7aa6d6";
  const timeLine = [scheduleSummary(course.schedule), course.location].filter(Boolean).join(", ");
  const uploadPeriod = period === "midterm" || period === "final" ? period : undefined;

  return (
    <AppleShell width="wide" className={styles.page}>
      <BackLink href="/dashboard/study" label="공부" />

      <div className={styles.layout}>
        <div className={styles.col}>
          <NowCard course={course} safety={safety} progress={progress} timeLine={timeLine} />
          <section aria-labelledby="course-upload-title" className={styles.block}>
            <div className={styles.blockHead}>
              <h2 id="course-upload-title">
                {uploadPeriod ? `${studyPeriodLabels[uploadPeriod]} 자료 추가` : "자료 추가"}
              </h2>
            </div>
            <p className={styles.blockSub}>강의 자료를 올리면 요약부터 연습 문제까지 여기 모여요</p>
            <div className={styles.uploadSurface}>
              <UploadZone courseId={course.id} period={uploadPeriod} />
            </div>
          </section>
        </div>

        <section
          aria-labelledby="course-materials-title"
          className={`${styles.block} ${styles.library}`}
        >
          <div className={styles.blockHead}>
            <h2 id="course-materials-title">자료</h2>
            <span className={styles.count}>{visibleMaterials.length}개</span>
          </div>
          <nav aria-label="시험 구분" className={styles.periods}>
            {(["all", "midterm", "final", "unassigned"] as const).map((tab) => (
              <Link
                key={tab}
                href={
                  tab === "all"
                    ? `/dashboard/study/${course.id}`
                    : `/dashboard/study/${course.id}?period=${tab}`
                }
                scroll={false}
                aria-current={period === tab ? "page" : undefined}
              >
                {tab === "midterm" ? "중간" : tab === "final" ? "기말" : studyPeriodLabels[tab]}
              </Link>
            ))}
          </nav>
          <MaterialsGrid
            key={period}
            courseId={course.id}
            materials={visibleMaterials}
            dotColor={dotColor}
            moveTargets={moveTargets}
            currentCourseId={course.id}
            period={period}
            allowPeriodActions
          />
        </section>
      </div>
    </AppleShell>
  );
}

function NowCard({
  course,
  safety,
  progress,
  timeLine,
}: {
  course: Course;
  safety: CourseSafety;
  progress: CourseStepInput;
  timeLine: string;
}) {
  const flow = deriveCourseSteps(course.id, progress);
  const unreadMaterial = safety.unreadMaterials[0] ?? null;
  const recentMaterial = course.materials[0] ?? null;
  const materialHref = (materialId: string) => `/dashboard/study/${course.id}/${materialId}`;
  const reviewTerm =
    course.semesterYear && course.semesterTerm
      ? academicTermKey(course.semesterYear, course.semesterTerm)
      : "personal";
  const reviewHref = `/dashboard/review?term=${reviewTerm}&course=${course.id}`;
  // Where each of the four steps is done: material, summary, questions, review.
  const stepHrefs = [
    "#course-materials-title",
    recentMaterial ? materialHref(recentMaterial.id) : "#upload-zone",
    progress.quizzes > 0
      ? `/dashboard/quiz?course=${course.id}`
      : recentMaterial
        ? `/dashboard/quiz?material=${recentMaterial.id}`
        : "#upload-zone",
    reviewHref,
  ];
  const title = safety.nextCritical
    ? `${safety.nextCritical.title} 준비`
    : unreadMaterial
      ? `${unreadMaterial.title} 요약 보기`
      : safety.wrongCount > 0
        ? "틀린 문제만 다시 풀기"
        : recentMaterial
          ? flow.next
          : "첫 자료를 넣어 볼까요";
  const primary = safety.nextCritical
    ? safety.nextCritical.kind === "exam"
      ? { href: `/dashboard/study/${course.id}/exam`, label: "시험 준비" }
      : {
          href: `/dashboard/calendar?scale=day&date=${kstDateKey(safety.nextCritical.endsAt ?? safety.nextCritical.startsAt)}`,
          label: "일정 확인",
        }
    : unreadMaterial
      ? { href: materialHref(unreadMaterial.id), label: "요약 보기" }
      : safety.wrongCount > 0
        ? { href: reviewHref, label: "오답 풀기" }
        : flow.cta === "복습하기"
          ? { href: reviewHref, label: "복습하기" }
          : recentMaterial
            ? flow.cta === "문제 만들기"
              ? { href: `/dashboard/quiz?material=${recentMaterial.id}`, label: "문제 만들기" }
              : flow.cta === "문제 풀기"
                ? { href: flow.href, label: flow.cta }
                : { href: materialHref(recentMaterial.id), label: "이어 보기" }
            : { href: "#upload-zone", label: "자료 넣기" };
  const secondary =
    safety.wrongCount > 0 && primary.href !== reviewHref
      ? { href: reviewHref, label: `오답 ${safety.wrongCount}개` }
      : recentMaterial && primary.label !== "문제 만들기"
        ? { href: `/dashboard/quiz?material=${recentMaterial.id}`, label: "문제 만들기" }
        : null;
  const meta =
    safety.reasons[0] ?? (recentMaterial ? flow.next : "강의자료를 넣으면 요약부터 시작해요");

  return (
    <section className={styles.hero} aria-label={`${course.name} 지금 할 것`}>
      <CourseTower
        courseId={course.id}
        name={course.name}
        tone={archTone(course.name, course.color)}
        stage={archStage(course.id, progress)}
        steps={flow.steps.map((step, index) => ({
          label: step.label,
          state: step.state,
          sub: step.sub,
          href: stepHrefs[index],
        }))}
      />
      <h1>{course.name}</h1>
      <p className={styles.place}>
        {course.category === "personal" ? "개인 공부" : (course.professor ?? "교수 정보 미등록")}
        {timeLine && `, ${timeLine}`}
      </p>
      <h2>{title}</h2>
      {(meta !== title || safety.risk === "danger") && (
        <p className={styles.reason}>
          {safety.risk === "danger" && <b>먼저 확인해요</b>}
          {safety.risk === "danger" && meta !== title && ", "}
          {meta !== title && meta}
        </p>
      )}
      <Link
        href={primary.href}
        className={`${ui.stone} ${styles.go}`}
        style={archButton(archTone(course.name, course.color)) as CSSProperties}
      >
        {primary.label}
      </Link>
      <nav className={styles.shortcuts} aria-label="과목 바로가기">
        {secondary && (
          <Link href={secondary.href} className={ui.quiet}>
            {secondary.label === "문제 만들기" ? (
              <PencilLine size={18} aria-hidden />
            ) : (
              <RotateCcw size={18} aria-hidden />
            )}
            {secondary.label}
          </Link>
        )}
        <Link href={`/dashboard/study/${course.id}/exam`} className={ui.quiet}>
          <ClipboardList size={18} aria-hidden /> 시험 준비
        </Link>
        <Link href={`/dashboard/study/${course.id}/lectures`} className={ui.quiet}>
          <Mic size={18} aria-hidden /> 강의 녹음
        </Link>
      </nav>
    </section>
  );
}
