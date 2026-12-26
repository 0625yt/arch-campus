"use client";

import Link from "next/link";
import { type CSSProperties, useMemo } from "react";
import { CourseArch } from "@/components/course-arch";
import { Chevron, GlyphTile } from "@/components/group";
import ui from "@/components/group.module.css";
import { ReviewIcon } from "@/components/menu-icons";
import { type ArchStage, archButton, archStage, archTone } from "@/lib/course-arch";
import type { CourseStepInput } from "@/lib/course-steps";
import type { CourseListItem } from "@/lib/data/materials";
import { type GapCourseDue, type GapStudyPlan, recommendGapStudy } from "@/lib/gap-study";
import { cn } from "@/lib/utils";
import styles from "./home.module.css";
import { formatKoreanClock, formatSpan, type NowState } from "./home-model";

const courseHref = (id: string) => `/dashboard/study/${encodeURIComponent(id)}`;
const lecturesHref = (id: string) => `${courseHref(id)}/lectures`;
const reviewHref = (courseId: string) => `/dashboard/review?course=${encodeURIComponent(courseId)}`;

interface NowView {
  /** The course whose arch stands beside the title, or a plain one. */
  arch: { id: string } | ArchStage;
  title: string;
  /** The live part of the second line, in the accent colour. */
  status?: string;
  detail?: string | null;
  actions: Array<{ label: string; href: string }>;
  plan?: { lead: string; plan: GapStudyPlan } | null;
  /** The plan when the headline itself is it. */
  study?: { lead: string; plan: GapStudyPlan };
}

interface NowProps {
  state: NowState;
  /** Questions in today's review (wrong-answer loop and due cards together). */
  dueReviewCount: number;
  dueCourses?: GapCourseDue[];
  hasTimetable: boolean;
  timetableImportHref: string;
  courses: CourseListItem[];
  progress: Record<string, CourseStepInput>;
  /** The arch above already tells what is on, so only what to study in between is left. */
  studyOnly?: boolean;
}

/** What is going on right now, and the one or two things to do about it. */
export function NowCard(props: NowProps) {
  const {
    state,
    dueReviewCount,
    dueCourses,
    hasTimetable,
    timetableImportHref,
    courses,
    progress,
  } = props;
  const view = useMemo(
    () => viewFor({ state, dueReviewCount, dueCourses, hasTimetable, timetableImportHref }),
    [state, dueReviewCount, dueCourses, hasTimetable, timetableImportHref],
  );

  const archId = typeof view.arch === "object" ? view.arch.id : null;
  const course = courses.find((c) => c.id === archId);
  const stage =
    typeof view.arch === "number"
      ? view.arch
      : course
        ? archStage(course.id, progress[course.id] ?? firstSteps(course.materialCount))
        : 4;

  if (props.studyOnly)
    return <StudyRow view={view} state={state} dueReviewCount={dueReviewCount} />;

  const tone = course ? archTone(course.name, course.color) : "blue";

  return (
    <section aria-label={sectionLabel(state)} className={styles.now}>
      <div className={styles.nowHead}>
        <div className="min-w-0">
          <h2>{view.title}</h2>
          <p>
            {view.status && <b>{view.status}</b>}
            {view.detail && <span>{view.detail}</span>}
          </p>
          <div className={styles.nowActions}>
            {view.actions.map((action, index) => (
              <Link
                key={action.label}
                href={action.href}
                className={index === 0 ? ui.stone : ui.quiet}
                style={index === 0 ? (archButton(tone) as CSSProperties) : undefined}
              >
                {action.label}
              </Link>
            ))}
          </div>
        </div>
        <CourseArch
          name={course?.name}
          color={course?.color}
          tone={tone}
          stage={stage}
          courseId={course?.id}
          className={styles.nowArch}
        />
      </div>
      {view.plan && <PlanRow {...view.plan} />}
    </section>
  );
}

/** One row under the arch: a review that fits before the next class, or today's review. */
function StudyRow({
  view,
  state,
  dueReviewCount,
}: {
  view: NowView;
  state: NowState;
  dueReviewCount: number;
}) {
  const next = state.kind === "gap" ? state.next : null;
  const plan = view.plan ?? view.study;
  const row = plan ? (
    <PlanRow {...plan} />
  ) : dueReviewCount > 0 && state.kind !== "during" ? (
    <Link href="/dashboard/review/today" className={cn(ui.row, styles.plan)}>
      <GlyphTile>
        <ReviewIcon />
      </GlyphTile>
      <span className="min-w-0">
        <span className={ui.rowTitle}>오늘 복습 {dueReviewCount}문제</span>
        <span className={ui.rowSub}>
          {next ? `${next.courseName} 전까지 풀기 좋아요` : "틀린 문제와 다시 볼 때가 된 문제"}
        </span>
      </span>
      <span className={ui.rowEnd}>
        <Chevron />
      </span>
    </Link>
  ) : null;
  return row && <section aria-label="지금 할 일">{row}</section>;
}

function PlanRow({ lead, plan }: { lead: string; plan: GapStudyPlan }) {
  return (
    <Link href={reviewHref(plan.courseId)} className={cn(ui.row, styles.plan)}>
      <GlyphTile>
        <ReviewIcon />
      </GlyphTile>
      <span className="min-w-0">
        <span className={ui.rowTitle}>
          {plan.courseName} {plan.cards}문제
        </span>
        <span className={ui.rowSub}>{lead} 풀기 좋아요</span>
      </span>
      <span className={ui.rowEnd}>
        약 {plan.minutes}분
        <Chevron />
      </span>
    </Link>
  );
}

/** Before the counts load, a course with material has its first stone. */
const firstSteps = (materials: number): CourseStepInput => ({
  materials,
  summarized: 0,
  quizzes: 0,
  dueCards: 0,
  retention: null,
});

function sectionLabel(state: NowState): string {
  if (state.kind === "during") return "지금 수업";
  if (state.kind === "before") return "다음 수업";
  return "지금 할 일";
}

type ViewInput = Omit<NowProps, "courses" | "progress" | "studyOnly">;

function viewFor({
  state,
  dueReviewCount,
  dueCourses = [],
  hasTimetable,
  timetableImportHref,
}: ViewInput): NowView {
  const planFor = (minutesFree: number, nextCourseId: string) =>
    recommendGapStudy({ minutesFree, nextCourseId, courses: dueCourses });
  const materials = (id: string) => ({ label: "과목 자료", href: courseHref(id) });
  const mostDue = [...dueCourses].sort((a, b) => b.dueCount - a.dueCount)[0];
  const review = {
    arch: mostDue ? { id: mostDue.courseId } : (3 as const),
    title: `오늘 복습 ${dueReviewCount}문제`,
    detail: "틀린 문제와 다시 볼 때가 된 문제",
  };
  const startReview = { label: "복습 시작", href: "/dashboard/review/today" };

  switch (state.kind) {
    case "during":
      return {
        arch: { id: state.slot.courseId },
        title: state.slot.courseName,
        status: `수업 중, ${formatSpan(state.remaining)} 남음`,
        detail: state.slot.location,
        actions: [
          { label: "녹음 올리기", href: lecturesHref(state.slot.courseId) },
          materials(state.slot.courseId),
        ],
      };
    case "before": {
      const plan = planFor(state.minutesUntil, state.slot.courseId);
      return {
        arch: { id: state.slot.courseId },
        title: state.slot.courseName,
        status: `${formatSpan(state.minutesUntil)} 뒤 시작`,
        detail: state.slot.location,
        actions: [
          materials(state.slot.courseId),
          { label: "녹음 준비", href: lecturesHref(state.slot.courseId) },
        ],
        plan: plan && { lead: "수업 전에", plan },
      };
    }
    case "after": {
      const plan =
        state.next && state.minutesUntilNext !== null
          ? planFor(state.minutesUntilNext, state.next.courseId)
          : null;
      return {
        arch: { id: state.slot.courseId },
        title: state.slot.courseName,
        status: `${state.minutesSince}분 전에 끝남`,
        detail: "지금 복습하면 오래 남아요",
        actions: [
          { label: "녹음과 자료", href: lecturesHref(state.slot.courseId) },
          { label: "복습하기", href: "/dashboard/review" },
        ],
        plan: plan &&
          state.next && { lead: `${state.next.courseName} ${state.next.startLabel} 전까지`, plan },
      };
    }
    case "gap": {
      const free = `${formatSpan(state.minutesFree)} 뒤 ${state.next.courseName}`;
      const plan = planFor(state.minutesFree, state.next.courseId);
      if (plan)
        return {
          arch: { id: plan.courseId },
          title: `${plan.courseName} 복습 ${plan.cards}문제`,
          status: free,
          detail: `약 ${plan.minutes}분 걸려요`,
          actions: [
            { label: "지금 풀기", href: reviewHref(plan.courseId) },
            { label: "다른 과목", href: "/dashboard/review" },
          ],
          study: { lead: `${state.next.courseName} ${state.next.startLabel} 전까지`, plan },
        };
      return {
        arch: { id: state.next.courseId },
        title: state.next.courseName,
        status: `${formatSpan(state.minutesFree)} 뒤 시작`,
        detail: state.next.location,
        actions: [materials(state.next.courseId), { label: "복습하기", href: "/dashboard/review" }],
      };
    }
    case "tomorrow":
      if (dueReviewCount > 0)
        return { ...review, actions: [startReview, materials(state.slot.courseId)] };
      return {
        arch: { id: state.slot.courseId },
        title: state.slot.courseName,
        detail: ["내일", formatKoreanClock(state.slot.startMinute), state.slot.location]
          .filter(Boolean)
          .join(" "),
        actions: [materials(state.slot.courseId)],
      };
    default:
      if (!hasTimetable)
        return {
          arch: 0,
          title: "시간표 등록하기",
          detail: "사진 한 장이면 수업이 채워져요",
          actions: [
            { label: "시간표 등록", href: timetableImportHref },
            { label: "자료 올리기", href: "/dashboard/study/unassigned#upload-zone" },
          ],
        };
      if (dueReviewCount > 0)
        return {
          ...review,
          actions: [startReview, { label: "일정 보기", href: "/dashboard/calendar" }],
        };
      return {
        arch: 4,
        title: "남은 수업이 없어요",
        detail: "다가오는 일정을 확인해 두세요",
        actions: [{ label: "일정 보기", href: "/dashboard/calendar" }],
      };
  }
}
