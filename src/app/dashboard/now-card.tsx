"use client";

import Link from "next/link";
import { useMemo } from "react";
import { type GapCourseDue, type GapStudyPlan, recommendGapStudy } from "@/lib/gap-study";
import { FocusArt, type FocusArtKind } from "./focus-art";
import styles from "./home.module.css";
import { type Deadline, formatKoreanClock, formatSpan, type NowState } from "./home-model";

const courseHref = (id: string) => `/dashboard/study/${encodeURIComponent(id)}`;
const lecturesHref = (id: string) => `${courseHref(id)}/lectures`;
const reviewHref = (courseId: string) => `/dashboard/review?course=${encodeURIComponent(courseId)}`;
const join = (...parts: Array<string | null | undefined>) => parts.filter(Boolean).join(", ");

/** The opening sentence of the home: where the student is in the day right now. */
export function nowHeadline(
  state: NowState,
  options: { hasTimetable: boolean; hadClass: boolean; dueToday: Deadline | undefined },
): { title: string; lead: string | null } {
  switch (state.kind) {
    case "during":
      return {
        title: `수업이 ${formatSpan(state.remaining)}\n남았어요`,
        lead: `${state.elapsed}분째 듣고 있어요`,
      };
    case "before":
      return {
        title: `다음 수업까지\n${formatSpan(state.minutesUntil)} 남았어요`,
        lead: join(`${state.slot.startLabel} ${state.slot.courseName}`, state.slot.location),
      };
    case "after":
      return {
        title: `${state.slot.courseName},\n지금 복습하기 좋아요`,
        lead: `수업이 ${state.minutesSince}분 전에 끝났어요`,
      };
    case "gap":
      return {
        title: `다음 수업까지\n${formatSpan(state.minutesFree)} 비어요`,
        lead: join(`${state.next.startLabel} ${state.next.courseName}`, state.next.location),
      };
    default: {
      if (state.kind === "none" && !options.hasTimetable)
        return {
          title: "시간표를 넣고\n시작해 보세요",
          lead: "수업 시간에 맞춰 홈이 바뀌어요",
        };
      const title = options.hadClass ? "오늘 수업은\n다 끝났어요" : "오늘은\n수업이 없어요";
      if (options.dueToday)
        return { title, lead: `${options.dueToday.title}, 오늘 ${options.dueToday.time} 마감` };
      return {
        title,
        lead:
          state.kind === "tomorrow"
            ? `내일 첫 수업은 ${formatKoreanClock(state.slot.startMinute)} ${state.slot.courseName}`
            : "남는 시간에 일정을 정리해 두세요",
      };
    }
  }
}

interface Focus {
  label: string;
  title: string;
  count?: boolean;
  meta: string | null;
  art: FocusArtKind;
  ink?: boolean;
  progress?: number;
  actions: Array<{ label: string; href: string }>;
  plan?: { lead: string; plan: GapStudyPlan } | null;
}

/** The one coloured block: a single thing worth doing at this point of the day. */
export function NowCard({
  state,
  dueReviewCount,
  dueCourses = [],
  hasTimetable,
  timetableImportHref,
}: {
  state: NowState;
  /** Questions in today's review (wrong-answer loop and due cards together). */
  dueReviewCount: number;
  dueCourses?: GapCourseDue[];
  hasTimetable: boolean;
  timetableImportHref: string;
}) {
  const focus = useMemo(
    () => focusFor(state, { dueReviewCount, dueCourses, hasTimetable, timetableImportHref }),
    [state, dueReviewCount, dueCourses, hasTimetable, timetableImportHref],
  );

  return (
    <section
      aria-label={sectionLabel(state)}
      className={styles.focus}
      data-tone={focus.ink ? "ink" : undefined}
    >
      <FocusArt kind={focus.art} className={styles.art} />
      <p className={styles.focusLabel}>{focus.label}</p>
      <h2 className={styles.focusTitle} data-size={focus.count ? "count" : undefined}>
        {focus.title}
      </h2>
      <p className={styles.focusMeta}>{focus.meta}</p>
      {focus.progress !== undefined && (
        <div
          role="progressbar"
          aria-label="수업 진행"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(focus.progress * 100)}
          className={styles.meter}
        >
          <div style={{ width: `${Math.round(focus.progress * 100)}%` }} />
        </div>
      )}
      <div className={styles.actions}>
        {focus.actions.map((action, index) => (
          <Link
            key={action.label}
            href={action.href}
            className={index === 0 ? styles.primary : styles.secondary}
          >
            {action.label}
          </Link>
        ))}
      </div>
      {focus.plan && (
        <Link href={reviewHref(focus.plan.plan.courseId)} className={styles.planLine}>
          <span>
            {focus.plan.lead}{" "}
            <b>
              {focus.plan.plan.courseName} {focus.plan.plan.cards}문제
            </b>
            , 약 {focus.plan.plan.minutes}분
          </span>
          <span className={styles.planGo}>풀기</span>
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

function focusFor(
  state: NowState,
  {
    dueReviewCount,
    dueCourses,
    hasTimetable,
    timetableImportHref,
  }: {
    dueReviewCount: number;
    dueCourses: GapCourseDue[];
    hasTimetable: boolean;
    timetableImportHref: string;
  },
): Focus {
  const planFor = (minutesFree: number, nextCourseId: string) =>
    recommendGapStudy({ minutesFree, nextCourseId, courses: dueCourses });
  const materials = (id: string) => ({ label: "과목 자료", href: courseHref(id) });
  const review: Omit<Focus, "actions"> = {
    label: "오늘 복습",
    title: `${dueReviewCount}문제`,
    count: true,
    meta: "틀렸거나 잊을 때가 됐어요",
    art: "cards",
  };
  const startReview = { label: "복습 시작", href: "/dashboard/review/today" };

  switch (state.kind) {
    case "during":
      return {
        label: "지금 수업",
        title: state.slot.courseName,
        meta: join(state.slot.location, `${state.slot.endLabel}까지`),
        art: "mic",
        ink: true,
        progress: state.progress,
        actions: [
          { label: "녹음 올리기", href: lecturesHref(state.slot.courseId) },
          materials(state.slot.courseId),
        ],
      };
    case "before": {
      const plan = planFor(state.minutesUntil, state.slot.courseId);
      return {
        label: "다음 수업",
        title: state.slot.courseName,
        meta: join(`${state.slot.startLabel}부터`, state.slot.location),
        art: "book",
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
        label: "방금 끝난 수업",
        title: state.slot.courseName,
        meta: "녹음과 자료를 지금 묶어 두면 복습이 쉬워요",
        art: "book",
        actions: [
          { label: "녹음·자료 보기", href: lecturesHref(state.slot.courseId) },
          { label: "복습하기", href: "/dashboard/review" },
        ],
        plan: plan &&
          state.next && {
            lead: `${state.next.courseName} ${state.next.startLabel} 전까지`,
            plan,
          },
      };
    }
    case "gap": {
      const plan = planFor(state.minutesFree, state.next.courseId);
      if (plan)
        return {
          label: `${plan.courseName} 복습`,
          title: `${plan.cards}문제`,
          count: true,
          meta: `약 ${plan.minutes}분, ${plan.reason === "next-class" ? "다음 수업 과목이에요" : "복습할 카드가 가장 많아요"}`,
          art: "cards",
          actions: [
            { label: "지금 풀기", href: reviewHref(plan.courseId) },
            { label: "다른 과목", href: "/dashboard/review" },
          ],
        };
      if (dueReviewCount > 0) return { ...review, actions: [startReview] };
      return {
        label: "다음 수업",
        title: state.next.courseName,
        meta: join(`${state.next.startLabel}부터`, state.next.location),
        art: "book",
        actions: [materials(state.next.courseId), { label: "복습하기", href: "/dashboard/review" }],
      };
    }
    case "tomorrow":
      if (dueReviewCount > 0)
        return { ...review, actions: [startReview, materials(state.slot.courseId)] };
      return {
        label: "내일 첫 수업",
        title: state.slot.courseName,
        meta: join(formatKoreanClock(state.slot.startMinute), state.slot.location),
        art: "book",
        actions: [materials(state.slot.courseId)],
      };
    default:
      if (!hasTimetable)
        return {
          label: "시작하기",
          title: "내 시간표",
          meta: "사진 한 장이면 수업이 채워져요",
          art: "calendar",
          actions: [
            { label: "시간표 등록", href: timetableImportHref },
            { label: "자료부터 올리기", href: "/dashboard/study/unassigned#upload-zone" },
          ],
        };
      if (dueReviewCount > 0)
        return {
          ...review,
          actions: [startReview, { label: "일정 보기", href: "/dashboard/calendar" }],
        };
      return {
        label: "이번 주",
        title: "일정 정리",
        meta: "다가오는 시험과 마감을 확인해 두세요",
        art: "calendar",
        actions: [{ label: "일정 보기", href: "/dashboard/calendar" }],
      };
  }
}
