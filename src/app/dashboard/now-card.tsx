"use client";

import { CalendarPlus } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useMemo } from "react";
import { CalendarIcon, ReviewIcon } from "@/components/menu-icons";
import { type GapCourseDue, type GapStudyPlan, recommendGapStudy } from "@/lib/gap-study";
import { cn } from "@/lib/utils";
import styles from "./home.module.css";
import { formatKoreanClock, formatSpan, type NowState } from "./home-model";
import { Chevron, CourseTile, GlyphTile } from "./home-parts";

const courseHref = (id: string) => `/dashboard/study/${encodeURIComponent(id)}`;
const lecturesHref = (id: string) => `${courseHref(id)}/lectures`;
const reviewHref = (courseId: string) => `/dashboard/review?course=${encodeURIComponent(courseId)}`;

interface NowView {
  tile: ReactNode;
  title: string;
  /** The live part of the second line, in the accent colour. */
  status?: string;
  detail?: string | null;
  actions: Array<{ label: string; href: string }>;
  plan?: { lead: string; plan: GapStudyPlan } | null;
}

interface NowProps {
  state: NowState;
  /** Questions in today's review (wrong-answer loop and due cards together). */
  dueReviewCount: number;
  dueCourses?: GapCourseDue[];
  hasTimetable: boolean;
  timetableImportHref: string;
}

/** What is going on right now, and the one or two things to do about it. */
export function NowCard(props: NowProps) {
  const { state, dueReviewCount, dueCourses, hasTimetable, timetableImportHref } = props;
  const view = useMemo(
    () => viewFor({ state, dueReviewCount, dueCourses, hasTimetable, timetableImportHref }),
    [state, dueReviewCount, dueCourses, hasTimetable, timetableImportHref],
  );

  return (
    <section aria-label={sectionLabel(state)} className={cn(styles.group, styles.now)}>
      <div className={styles.nowHead}>
        {view.tile}
        <div className="min-w-0">
          <h2 className={styles.nowTitle}>{view.title}</h2>
          <p className={styles.nowSub}>
            {view.status && <b>{view.status}</b>}
            {view.status && view.detail && ", "}
            {view.detail}
          </p>
        </div>
      </div>
      <div className={styles.actions}>
        {view.actions.map((action, index) => (
          <Link
            key={action.label}
            href={action.href}
            className={index === 0 ? styles.primary : styles.secondary}
          >
            {action.label}
          </Link>
        ))}
      </div>
      {view.plan && (
        <Link href={reviewHref(view.plan.plan.courseId)} className={cn(styles.row, styles.plan)}>
          <GlyphTile>
            <ReviewIcon />
          </GlyphTile>
          <span className="min-w-0">
            <span className={styles.rowTitle}>
              {view.plan.plan.courseName} {view.plan.plan.cards}문제
            </span>
            <span className={styles.rowSub}>{view.plan.lead} 풀기 좋아요</span>
          </span>
          <span className={styles.rowEnd}>
            약 {view.plan.plan.minutes}분
            <Chevron />
          </span>
        </Link>
      )}
    </section>
  );
}

function sectionLabel(state: NowState): string {
  if (state.kind === "during") return "지금 수업";
  if (state.kind === "before") return "다음 수업";
  return "지금 할 일";
}

function viewFor({
  state,
  dueReviewCount,
  dueCourses = [],
  hasTimetable,
  timetableImportHref,
}: NowProps): NowView {
  const planFor = (minutesFree: number, nextCourseId: string) =>
    recommendGapStudy({ minutesFree, nextCourseId, courses: dueCourses });
  const materials = (id: string) => ({ label: "과목 자료", href: courseHref(id) });
  const course = (slot: { courseName: string; color: string | null }) => (
    <CourseTile name={slot.courseName} color={slot.color} large />
  );
  const reviewTile = (
    <GlyphTile large>
      <ReviewIcon />
    </GlyphTile>
  );
  const review = {
    tile: reviewTile,
    title: `오늘 복습 ${dueReviewCount}문제`,
    detail: "틀린 문제와 다시 볼 때가 된 문제",
  };
  const startReview = { label: "복습 시작", href: "/dashboard/review/today" };

  switch (state.kind) {
    case "during":
      return {
        tile: course(state.slot),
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
        tile: course(state.slot),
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
        tile: course(state.slot),
        title: state.slot.courseName,
        status: `${state.minutesSince}분 전에 끝남`,
        detail: "지금 복습하면 오래 남아요",
        actions: [
          { label: "녹음·자료 보기", href: lecturesHref(state.slot.courseId) },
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
          tile: reviewTile,
          title: `${plan.courseName} 복습 ${plan.cards}문제`,
          status: free,
          detail: `약 ${plan.minutes}분 걸려요`,
          actions: [
            { label: "지금 풀기", href: reviewHref(plan.courseId) },
            { label: "다른 과목", href: "/dashboard/review" },
          ],
        };
      return {
        tile: course(state.next),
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
        tile: course(state.slot),
        title: state.slot.courseName,
        detail: ["내일", formatKoreanClock(state.slot.startMinute), state.slot.location]
          .filter(Boolean)
          .join(" "),
        actions: [materials(state.slot.courseId)],
      };
    default:
      if (!hasTimetable)
        return {
          tile: (
            <GlyphTile large>
              <CalendarPlus size={22} strokeWidth={2} />
            </GlyphTile>
          ),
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
        tile: (
          <GlyphTile large>
            <CalendarIcon />
          </GlyphTile>
        ),
        title: "남은 수업이 없어요",
        detail: "다가오는 일정을 확인해 두세요",
        actions: [{ label: "일정 보기", href: "/dashboard/calendar" }],
      };
  }
}
