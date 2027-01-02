import type { EventView } from "@/lib/data/events";
import { studyTargetTime } from "@/lib/format-event";
import { dateKeyToDayNumber, kstDateKey } from "@/lib/kst";
import { type StudyWorkspace, scheduleStudyTasks } from "@/lib/study-plan";

/** An exam this close gets its own line on the home, with today's share of its plan. */
export const EXAM_FOCUS_DAYS = 14;

export interface ExamFocus {
  eventId: string;
  title: string;
  courseName: string | null;
  days: number;
  dDay: string;
  /** Today's share of the exam's study plan, or null when it has none yet. */
  today: { left: number; minutes: number; done: number } | null;
  href: string;
}

const PLANS_HREF = "/dashboard/study/plans";

/** The nearest exam within two weeks, and what its study plan asks of today. */
export function buildExamFocus(
  events: EventView[],
  workspace: StudyWorkspace | null,
  now: Date,
): ExamFocus | null {
  const todayKey = kstDateKey(now);
  const todayNumber = dateKeyToDayNumber(todayKey);
  const exam = events
    .filter((event) => event.kind === "exam")
    .map((event) => {
      const target = studyTargetTime(event);
      return { event, target, days: dateKeyToDayNumber(kstDateKey(target)) - todayNumber };
    })
    .filter(({ event, target, days }) => {
      if (days < 0 || days > EXAM_FOCUS_DAYS) return false;
      // A timed exam that already started today is over for planning.
      return event.allDay || days > 0 || new Date(target) >= now;
    })
    .sort((a, b) => a.target.localeCompare(b.target))[0];
  if (!exam) return null;

  const { event, days } = exam;
  const examDate = kstDateKey(exam.target);
  const plan = workspace?.plans.find(
    (item) =>
      !item.archived &&
      (item.eventId === event.id ||
        (!item.eventId && item.courseId === event.courseId && item.targetDate === examDate)),
  );
  let today: ExamFocus["today"] = null;
  if (plan && workspace) {
    const mine = scheduleStudyTasks(workspace, todayKey).filter(
      (entry) => entry.plan.id === plan.id && entry.date === todayKey,
    );
    const left = mine.filter((entry) => entry.task.status === "pending");
    today = {
      left: left.length,
      minutes: left.reduce((sum, entry) => sum + entry.task.minutes, 0),
      done: mine.length - left.length,
    };
  }
  const canPrefill = !plan && event.courseId && !event.id.startsWith("academic-");
  return {
    eventId: event.id,
    title: event.title,
    courseName: event.courseName,
    days,
    dDay: days === 0 ? "오늘" : `D-${days}`,
    today,
    href: canPrefill ? `${PLANS_HREF}?exam=${encodeURIComponent(event.id)}` : PLANS_HREF,
  };
}

/** The second line of the home row. */
export function examFocusDetail(focus: ExamFocus): string {
  if (!focus.today) return "계획을 만들면 매일 할 분량을 나눠 드려요";
  const { left, minutes, done } = focus.today;
  if (left > 0) return `오늘 ${left}개 남음, 약 ${minutes}분`;
  if (done > 0) return `오늘 분량 ${done}개 끝냈어요`;
  return "오늘은 쉬는 날이에요";
}
