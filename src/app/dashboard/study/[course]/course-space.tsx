import { ClipboardList, Mic } from "lucide-react";
import Link from "next/link";
import { AppleShell } from "@/components/apple-shell";
import { CourseArch } from "@/components/course-arch";
import ui from "@/components/group.module.css";
import { BackLink } from "@/components/page-header";
import { academicTermKey } from "@/lib/academic";
import { archStage } from "@/lib/course-arch";
import { type CourseStepInput, deriveCourseSteps } from "@/lib/course-steps";
import type { getCourseByRouteKey } from "@/lib/data/materials";
import type { getCourseSafetyDetail } from "@/lib/data/semester-safety";
import { formatEventLabel } from "@/lib/format-event";
import { kstDateKey } from "@/lib/kst";
import { matchesStudyPeriod, type StudyPeriodView, studyPeriodLabels } from "@/lib/study-period";
import { cn } from "@/lib/utils";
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
    <section className={styles.hero} aria-label={`${course.name} 지금 할 것`}>
      <CourseArch
        name={course.name}
        color={course.color}
        stage={archStage(course.id, progress)}
        courseId={course.id}
        className={styles.arch}
      />
      <h1>{course.name}</h1>
      <p className={styles.place}>
        {course.category === "personal" ? "개인 공부" : (course.professor ?? "교수 정보 미등록")}
        {timeLine && `, ${timeLine}`}
      </p>
      <ol className={styles.steps} aria-label={`${course.name} 공부 단계`}>
        {flow.steps.map((step) => (
          <li
            key={step.label}
            data-state={step.state}
            aria-current={step.state === "now" ? "step" : undefined}
          >
            {step.label}
            <span className="sr-only">{step.state === "done" ? ", 끝남" : ""}</span>
            <small>{step.sub}</small>
          </li>
        ))}
      </ol>
      <h2>{title}</h2>
      {(meta !== title || safety.risk !== "safe") && (
        <p className={styles.reason}>
          {safety.risk !== "safe" && (
            <span className={styles.risk} data-risk={safety.risk}>
              {safety.risk === "danger" ? "우선 확인" : "살펴볼 것 있음"}
            </span>
          )}
          {safety.risk !== "safe" && meta !== title && ", "}
          {meta !== title && meta}
        </p>
      )}
      <div className={cn(ui.actions, styles.actions)}>
        <Link href={primary.href} className={ui.primary}>
          {primary.label}
        </Link>
        {secondary && (
          <Link href={secondary.href} className={ui.secondary}>
            {secondary.label}
          </Link>
        )}
      </div>
      <nav className={styles.shortcuts} aria-label="과목 바로가기">
        <Link href={`/dashboard/study/${course.id}/exam`}>
          <ClipboardList size={18} aria-hidden /> 시험 준비
        </Link>
        <Link href={`/dashboard/study/${course.id}/lectures`}>
          <Mic size={18} aria-hidden /> 강의 녹음
        </Link>
      </nav>
    </section>
  );
}
