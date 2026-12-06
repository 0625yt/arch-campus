import { ChevronLeft, ChevronRight, ClipboardList, Mic } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { AppleShell } from "@/components/apple-shell";
import { StepRail } from "@/components/step-rail";
import { academicTermKey } from "@/lib/academic";
import { type CourseStepInput, deriveCourseSteps } from "@/lib/course-steps";
import type { getCourseByRouteKey } from "@/lib/data/materials";
import type { getCourseSafetyDetail } from "@/lib/data/semester-safety";
import { formatEventLabel } from "@/lib/format-event";
import { kstDateKey } from "@/lib/kst";
import { matchesStudyPeriod, type StudyPeriodView, studyPeriodLabels } from "@/lib/study-period";
import styles from "./course.module.css";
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
  const timeLine = [course.schedule?.join(", "), course.location].filter(Boolean).join(", ");
  const uploadPeriod = period === "midterm" || period === "final" ? period : undefined;

  return (
    <AppleShell width="wide" className={styles.page}>
      <Link href="/dashboard/study" className={`glass-card home-glass ${styles.back}`}>
        <ChevronLeft size={18} aria-hidden /> 공부
      </Link>

      <header className={styles.head} style={{ "--course-color": dotColor } as CSSProperties}>
        <p className={styles.kicker}>
          {course.category === "personal" ? "개인 공부" : (course.professor ?? "교수 정보 미등록")}
        </p>
        <h1>{course.name}</h1>
        {timeLine && <p className={styles.timeLine}>{timeLine}</p>}
        <nav className={styles.shortcuts} aria-label="과목 바로가기">
          <Link href={`/dashboard/study/${course.id}/exam`} className="glass-card home-glass">
            <ClipboardList size={16} aria-hidden /> 시험 준비
          </Link>
          <Link href={`/dashboard/study/${course.id}/lectures`} className="glass-card home-glass">
            <Mic size={16} aria-hidden /> 강의 녹음
          </Link>
        </nav>
      </header>

      <div className={styles.layout}>
        <div className={styles.col}>
          <NowCard course={course} safety={safety} progress={progress} />
          <section
            aria-labelledby="course-upload-title"
            className={`glass-card home-glass ${styles.block}`}
          >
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
          className={`glass-card home-glass ${styles.block} ${styles.library}`}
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
}: {
  course: Course;
  safety: CourseSafety;
  progress: CourseStepInput;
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
  const title = safety.nextCritical
    ? `${formatEventLabel(safety.nextCritical)} 준비`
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
    <section
      className={`glass-card home-glass ${styles.now}`}
      aria-label={`${course.name} 지금 할 것`}
    >
      <div className={styles.nowTop}>
        <span className={styles.nowKick}>지금 할 것</span>
        {safety.risk !== "safe" && (
          <span className={styles.risk} data-risk={safety.risk}>
            {safety.risk === "danger" ? "우선 확인" : "살펴볼 것 있음"}
          </span>
        )}
      </div>
      <h2>{title}</h2>
      {meta !== title && <p className={styles.nowMeta}>{meta}</p>}
      <StepRail steps={flow.steps} className={styles.nowRail} label={`${course.name} 공부 단계`} />
      <div className={styles.nowActions}>
        <Link href={primary.href} className={styles.primary}>
          {primary.label}
          <ChevronRight size={17} aria-hidden />
        </Link>
        {secondary && (
          <Link href={secondary.href} className={styles.secondary}>
            {secondary.label}
          </Link>
        )}
      </div>
    </section>
  );
}
