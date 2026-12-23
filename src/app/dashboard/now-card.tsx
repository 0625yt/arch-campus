"use client";

import Link from "next/link";
import { useMemo } from "react";
import type { CourseListItem } from "@/lib/data/materials";
import { type GapCourseDue, type GapStudyPlan, recommendGapStudy } from "@/lib/gap-study";
import { deriveNowState, formatCountdownBig, formatKoreanClock, type NowState } from "./home-model";

const PRIMARY =
  "inline-flex min-h-[50px] flex-1 basis-[150px] items-center justify-center rounded-full px-5 py-3 text-center text-[16px] wght-600 transition-transform active:scale-[0.97]";
const SOFT =
  "inline-flex min-h-[50px] flex-initial items-center justify-center rounded-full px-5 py-3 text-center text-[16px] wght-600 transition-transform active:scale-[0.97]";

const courseHref = (id: string) => `/dashboard/study/${encodeURIComponent(id)}`;
const lecturesHref = (id: string) => `${courseHref(id)}/lectures`;

/** The "now" hero: one sentence and one action that follow the day's timetable. */
export function NowCard({
  courses,
  now,
  dueReviewCount,
  dueCourses = [],
  hasTimetable,
  timetableImportHref,
}: {
  courses: CourseListItem[];
  now: Date;
  /** Questions in today's review (wrong-answer loop and due cards together). */
  dueReviewCount: number;
  dueCourses?: GapCourseDue[];
  hasTimetable: boolean;
  timetableImportHref: string;
}) {
  const state = useMemo(() => deriveNowState(courses, now), [courses, now]);
  const ink = state.kind === "during";
  const plan = useMemo(() => {
    if (state.kind === "gap")
      return recommendGapStudy({
        minutesFree: state.minutesFree,
        nextCourseId: state.next.courseId,
        courses: dueCourses,
      });
    if (state.kind === "before")
      return recommendGapStudy({
        minutesFree: state.minutesUntil,
        nextCourseId: state.slot.courseId,
        courses: dueCourses,
      });
    if (state.kind === "after" && state.next && state.minutesUntilNext !== null)
      return recommendGapStudy({
        minutesFree: state.minutesUntilNext,
        nextCourseId: state.next.courseId,
        courses: dueCourses,
      });
    return null;
  }, [state, dueCourses]);

  return (
    <section
      aria-label={sectionLabel(state)}
      className={`glass-card home-glass p-5 ${ink ? "home-glass-ink" : "text-fg"}`}
    >
      {!hasTimetable && state.kind === "none" ? (
        <FirstUse href={timetableImportHref} />
      ) : (
        <Scene state={state} dueReviewCount={dueReviewCount} plan={plan} />
      )}
    </section>
  );
}

function FirstUse({ href }: { href: string }) {
  return (
    <>
      <Head
        kicker="시작하기"
        title="시간표를 등록해 보세요"
        meta="수업 시간에 맞춰 홈이 바뀌어요"
      />
      <div className="mt-4 flex flex-wrap gap-2">
        <Link
          href={href}
          className={`${PRIMARY} bg-accent text-on-accent shadow-[0_8px_20px_-10px_rgb(29_78_216/0.7)]`}
        >
          시간표 등록
        </Link>
        <Link
          href="/dashboard/study/unassigned#upload-zone"
          className={`${SOFT} bg-surface-strong text-fg`}
        >
          자료부터 올리기
        </Link>
      </div>
    </>
  );
}

function sectionLabel(state: NowState): string {
  if (state.kind === "during") return "지금 수업";
  if (state.kind === "before") return "다음 수업";
  return "지금 할 일";
}

function Head({
  kicker,
  title,
  meta,
  big,
  bigLabel,
  ink,
}: {
  kicker: string;
  title: string;
  meta?: string | null;
  big?: string;
  bigLabel?: string;
  ink?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className={`text-[13px] wght-600 ${ink ? "text-[#FF8A80]" : "text-accent"}`}>{kicker}</p>
        <h2 className="mt-1 break-keep text-[24px] leading-[1.25] wght-600 tracking-[-0.02em] [overflow-wrap:anywhere]">
          {title}
        </h2>
        {meta && (
          <p
            className={`mt-1 break-keep text-[14px] [overflow-wrap:anywhere] ${ink ? "text-white/70" : "text-fg-muted"}`}
          >
            {meta}
          </p>
        )}
      </div>
      {big && (
        <div className="shrink-0 text-right">
          <b className="block text-[44px] leading-none wght-500 tabular-nums tracking-[-0.03em] sm:text-[52px]">
            {big}
          </b>
          {bigLabel && (
            <span className={`text-[13px] wght-500 ${ink ? "text-white/65" : "text-fg-muted"}`}>
              {bigLabel}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

const reviewHref = (courseId: string) => `/dashboard/review?course=${encodeURIComponent(courseId)}`;

function PlanLine({ plan, lead }: { plan: GapStudyPlan; lead: string }) {
  return (
    <Link
      href={reviewHref(plan.courseId)}
      className="mt-3 flex min-h-11 items-center justify-between gap-3 rounded-[14px] bg-white/55 px-4 py-2 text-[14px]"
    >
      <span className="min-w-0 break-keep">
        {lead}{" "}
        <b className="wght-600">
          {plan.courseName} {plan.cards}문제
        </b>{" "}
        <span className="text-fg-muted">약 {plan.minutes}분</span>
      </span>
      <span className="shrink-0 wght-600 text-accent">풀기</span>
    </Link>
  );
}

function planMeta(plan: GapStudyPlan): string {
  return plan.reason === "next-class"
    ? `약 ${plan.minutes}분 · 다음 수업 과목이에요`
    : `약 ${plan.minutes}분 · 복습할 카드가 가장 많아요`;
}

function Scene({
  state,
  dueReviewCount,
  plan,
}: {
  state: NowState;
  dueReviewCount: number;
  plan: GapStudyPlan | null;
}) {
  const primary = "bg-accent text-on-accent shadow-[0_8px_20px_-10px_rgb(29_78_216/0.7)]";
  const soft = "bg-accent-soft text-accent";

  switch (state.kind) {
    case "before":
      return (
        <>
          <Head
            kicker="다음 수업"
            title={state.slot.courseName}
            meta={state.slot.location}
            big={formatCountdownBig(state.minutesUntil)}
            bigLabel="남았어요"
          />
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href={courseHref(state.slot.courseId)} className={`${PRIMARY} ${primary}`}>
              과목 자료
            </Link>
            <Link href={lecturesHref(state.slot.courseId)} className={`${SOFT} ${soft}`}>
              녹음 준비
            </Link>
          </div>
          {plan && <PlanLine plan={plan} lead="수업 전에" />}
        </>
      );
    case "during":
      return (
        <>
          <Head
            ink
            kicker="수업 중"
            title={state.slot.courseName}
            meta={[state.slot.location, `${state.slot.endLabel}까지`].filter(Boolean).join(" · ")}
            big={formatCountdownBig(state.remaining)}
            bigLabel={`남았어요 · ${state.elapsed}분째`}
          />
          <div
            role="progressbar"
            aria-label="수업 진행"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(state.progress * 100)}
            className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/15"
          >
            <div
              className="h-full rounded-full bg-white"
              style={{ width: `${Math.round(state.progress * 100)}%` }}
            />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href={lecturesHref(state.slot.courseId)}
              className={`${PRIMARY} bg-white text-[#1D1D1F]`}
            >
              녹음 올리기
            </Link>
            <Link
              href={courseHref(state.slot.courseId)}
              className={`${SOFT} bg-white/12 text-white`}
            >
              과목 자료
            </Link>
          </div>
        </>
      );
    case "after":
      return (
        <>
          <Head
            kicker="방금 끝난 수업"
            title={`${state.slot.courseName} 복습할 때예요`}
            meta={`${state.minutesSince}분 전에 끝났어요`}
          />
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href={lecturesHref(state.slot.courseId)} className={`${PRIMARY} ${primary}`}>
              녹음·자료 보기
            </Link>
            <Link href="/dashboard/review" className={`${SOFT} ${soft}`}>
              복습하기
            </Link>
          </div>
          {plan && state.next && (
            <PlanLine
              plan={plan}
              lead={`${state.next.courseName} ${state.next.startLabel} 전까지`}
            />
          )}
        </>
      );
    case "gap":
      if (plan)
        return (
          <>
            <Head
              kicker={`공강 ${state.minutesFree}분 · 다음 ${state.next.courseName} ${state.next.startLabel}`}
              title={`${plan.courseName} ${plan.cards}문제 풀어 볼까요`}
              meta={planMeta(plan)}
              big={formatCountdownBig(state.minutesFree)}
              bigLabel="남았어요"
            />
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Link href={reviewHref(plan.courseId)} className={`${PRIMARY} ${primary}`}>
                지금 풀기
              </Link>
              <Link href="/dashboard/review" className={`${SOFT} ${soft}`}>
                다른 과목
              </Link>
            </div>
          </>
        );
      return (
        <>
          <Head
            kicker={`공강 ${state.minutesFree}분`}
            title={`다음 수업 ${state.next.courseName}까지`}
            meta={`${state.next.startLabel} 시작${state.next.location ? ` · ${state.next.location}` : ""}`}
            big={formatCountdownBig(state.minutesFree)}
            bigLabel="남았어요"
          />
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Link
              href={dueReviewCount > 0 ? "/dashboard/review/today" : "/dashboard/review"}
              className={`${PRIMARY} ${primary}`}
            >
              복습하기
            </Link>
            {dueReviewCount > 0 && (
              <p className="text-[14px] text-fg-muted">
                오늘 복습{" "}
                <span className="wght-600 tabular-nums text-fg">{dueReviewCount}문제</span>
              </p>
            )}
          </div>
        </>
      );
    case "tomorrow":
      return (
        <>
          <Head
            kicker="내일 첫 수업"
            title={`${state.slot.courseName}, ${formatKoreanClock(state.slot.startMinute)}`}
            meta={state.slot.location}
          />
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Link href={courseHref(state.slot.courseId)} className={`${PRIMARY} ${primary}`}>
              과목 자료
            </Link>
            {dueReviewCount > 0 && (
              <Link href="/dashboard/review/today" className={`${SOFT} ${soft}`}>
                오늘 복습 {dueReviewCount}문제
              </Link>
            )}
          </div>
        </>
      );
    default:
      return (
        <>
          <Head
            kicker="오늘"
            title="오늘 남은 수업이 없어요"
            meta="남는 시간에 일정을 정리해 두세요"
          />
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/dashboard/calendar" className={`${PRIMARY} ${primary}`}>
              일정 보기
            </Link>
            {dueReviewCount > 0 && (
              <Link href="/dashboard/review/today" className={`${SOFT} ${soft}`}>
                오늘 복습 {dueReviewCount}문제
              </Link>
            )}
          </div>
        </>
      );
  }
}
