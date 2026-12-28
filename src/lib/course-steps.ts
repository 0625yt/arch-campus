import type { RailStep, StepState, StepTone } from "@/components/step-rail";

export interface CourseStepInput {
  materials: number;
  summarized: number;
  quizzes: number;
  /** Quizzes with no answer yet. */
  unsolved?: number;
  dueCards: number;
  retention: number | null;
}

export interface CourseNextStep {
  steps: RailStep[];
  /** One line under the bars saying what is left, in plain words. */
  next: string;
  cta: string;
  href: string;
}

const LABELS = ["자료", "요약", "문제", "복습"] as const;
const TONES: readonly StepTone[] = ["add", "summary", "quiz", "review"];

/** Turns a course's counts into the four study steps and the one thing to do next. */
export function deriveCourseSteps(courseId: string, p: CourseStepInput): CourseNextStep {
  const base = `/dashboard/study/${courseId}`;
  const unread = Math.max(0, p.materials - p.summarized);
  const subs = [
    `${p.materials}개`,
    `${Math.min(p.summarized, p.materials)}/${p.materials}`,
    `${p.quizzes}세트`,
    p.retention === null ? (p.dueCards ? `${p.dueCards}장` : "아직") : `기억 ${p.retention}%`,
  ];
  let now: number;
  let next: string;
  let cta: string;
  let href: string;
  if (p.materials === 0) {
    now = 0;
    next = "강의자료를 넣으면 요약부터 시작해요";
    cta = "자료 넣기";
    href = `${base}#upload-zone`;
  } else if (unread > 0) {
    now = 1;
    next = `요약을 아직 안 본 자료 ${unread}개`;
    cta = "요약 보기";
    href = base;
  } else if (p.quizzes === 0) {
    now = 2;
    next = "요약한 자료로 문제를 만들어 보세요";
    cta = "문제 만들기";
    href = base;
  } else if (p.dueCards > 0) {
    now = 3;
    next = `오늘 복습할 카드 ${p.dueCards}장`;
    cta = "복습하기";
    href = `/dashboard/review?course=${courseId}`;
  } else if (p.unsolved) {
    now = 2;
    next = `아직 안 푼 문제 ${p.unsolved}세트`;
    cta = "문제 풀기";
    href = `/dashboard/quiz?course=${courseId}`;
  } else {
    now = 4;
    next = "오늘 할 공부를 모두 마쳤어요";
    cta = "과목 열기";
    href = base;
  }
  const steps = LABELS.map((label, i): RailStep => {
    const state: StepState = i < now ? "done" : i === now ? "now" : "todo";
    return { label, state, sub: subs[i], tone: TONES[i] };
  });
  return { steps, next, cta, href };
}
