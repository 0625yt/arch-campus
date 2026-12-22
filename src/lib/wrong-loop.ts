import { addDaysToDateKey, kstDateKey, kstDateKeyToIso } from "@/lib/kst";

/**
 * Wrong-answer graduation loop (no I/O, so it can be tested on its own):
 *   miss → "retry": the same question again from the next KST day (options shuffled)
 *   retry answered right on or after its day → "twin": a similar new question TWIN_DELAY_DAYS later
 *   twin answered right on or after its day → "graduated"
 * A miss anywhere, on the original or on its twin, starts the loop again at "retry".
 */
export type LoopStage = "retry" | "twin" | "graduated";

export const TWIN_DELAY_DAYS = 4;

export interface LoopState {
  stage: LoopStage;
  dueAt: string;
  misses: number;
  twinQuizId: string | null;
  twinQuestionId: number | null;
  graduatedAt: string | null;
  lastGradedAt: string | null;
}

export interface LoopEvent {
  correct: boolean;
  at: Date;
  /** "original": the missed question itself. "twin": the similar question made for it. */
  via: "original" | "twin";
}

/** Midnight KST, `days` days after the KST day of `at`. */
export function kstDayStart(at: Date, days: number): string {
  return kstDateKeyToIso(addDaysToDateKey(kstDateKey(at), days));
}

/**
 * The state after one graded answer, or null when nothing changes (and nothing should be
 * written). A correct answer before the step's day leaves the step as it is: getting the
 * same question right minutes after seeing its answer shows recall, not learning.
 */
export function nextLoopState(current: LoopState | null, event: LoopEvent): LoopState | null {
  const at = event.at.toISOString();
  if (!event.correct)
    return {
      stage: "retry",
      dueAt: kstDayStart(event.at, 1),
      misses: (current?.misses ?? 0) + 1,
      // The last twin stays linked while in "retry" (a self-accepted twin can still find its
      // original); moving on to "twin" again clears it, so the next round gets a fresh twin.
      twinQuizId: current?.twinQuizId ?? null,
      twinQuestionId: current?.twinQuestionId ?? null,
      graduatedAt: null,
      lastGradedAt: at,
    };
  if (!current) return null;
  const reached = event.at.getTime() >= Date.parse(current.dueAt);
  if (event.via === "original" && current.stage === "retry" && reached)
    return {
      ...current,
      stage: "twin",
      dueAt: kstDayStart(event.at, TWIN_DELAY_DAYS),
      twinQuizId: null,
      twinQuestionId: null,
      lastGradedAt: at,
    };
  if (event.via === "twin" && current.stage === "twin" && reached)
    return { ...current, stage: "graduated", graduatedAt: at, lastGradedAt: at };
  return null;
}

/**
 * The student accepted their own answer as right (self-assessment) after it was graded wrong.
 * Returns the new state, "delete" when that miss was the only one (the loop never should
 * have opened), or null for no change. Undoing the acceptance is just a miss again.
 */
export function acceptedLoopState(
  current: LoopState,
  at: Date,
  via: "original" | "twin",
): LoopState | "delete" | null {
  if (current.stage !== "retry") return null;
  const misses = Math.max(current.misses - 1, 0);
  if (via === "twin")
    return { ...current, stage: "graduated", misses, graduatedAt: at.toISOString() };
  if (misses === 0) return "delete";
  return {
    ...current,
    stage: "twin",
    misses,
    dueAt: kstDayStart(at, TWIN_DELAY_DAYS),
    twinQuizId: null,
    twinQuestionId: null,
  };
}

/** Stable per-day order, so a reload shows the same order but tomorrow's retry differs. */
export function shuffledOrder<T>(items: T[], seed: string): T[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    const j = h % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export interface LoopItemForOrder {
  courseId: string | null;
  materialId: string | null;
  misses: number;
  dueAt: string;
}

/**
 * Exam in 7 days or less: that course's questions first, and within it the exam-scope
 * materials first. Then the most-missed, then the longest waiting.
 */
export function orderLoopItems<T extends LoopItemForOrder>(
  items: T[],
  examFocus: Map<string, { scopeMaterialIds: string[] }>,
): T[] {
  const rank = (item: T) => {
    const focus = item.courseId ? examFocus.get(item.courseId) : undefined;
    if (!focus) return 2;
    if (!focus.scopeMaterialIds.length) return 1;
    return item.materialId && focus.scopeMaterialIds.includes(item.materialId) ? 0 : 1;
  };
  return [...items].sort(
    (a, b) => rank(a) - rank(b) || b.misses - a.misses || a.dueAt.localeCompare(b.dueAt),
  );
}

export function inExamRange(
  item: Pick<LoopItemForOrder, "courseId" | "materialId">,
  examFocus: Map<string, { scopeMaterialIds: string[] }>,
): boolean {
  const focus = item.courseId ? examFocus.get(item.courseId) : undefined;
  if (!focus) return false;
  return (
    !focus.scopeMaterialIds.length ||
    (!!item.materialId && focus.scopeMaterialIds.includes(item.materialId))
  );
}

export interface LoopItemView extends LoopItemForOrder {
  id: string;
  quizId: string;
  questionId: number;
  topic: string;
  stage: LoopStage;
  twinQuizId: string | null;
  twinQuestionId: number | null;
  quizTitle: string;
}

export type ExamFocus = Map<string, { scopeMaterialIds: string[] }>;

/** One quiz to open in the solver: retries of one quiz, or twins kept in one twin quiz. */
export interface LoopBlock {
  kind: "retry" | "twin";
  quizId: string;
  title: string;
  questionIds: number[];
  inExam: boolean;
}

export interface TodaySession {
  /** Questions to answer today, twins still to be made included. */
  total: number;
  blocks: LoopBlock[];
  /** Twin steps due today whose similar question has not been made yet. */
  waitingTwins: number;
  /** Next due time after today's, for the empty state. */
  nextDueAt: string | null;
}

export function buildTodaySession(
  items: LoopItemView[],
  examFocus: ExamFocus,
  now = Date.now(),
): TodaySession {
  const open = items.filter((item) => item.stage !== "graduated");
  const due = orderLoopItems(
    open.filter((item) => Date.parse(item.dueAt) <= now),
    examFocus,
  );
  const blocks = new Map<string, LoopBlock>();
  let waitingTwins = 0;
  for (const item of due) {
    if (item.stage === "twin" && !(item.twinQuizId && item.twinQuestionId)) {
      waitingTwins++;
      continue;
    }
    const kind = item.stage === "twin" ? "twin" : "retry";
    const quizId = kind === "twin" ? (item.twinQuizId as string) : item.quizId;
    const questionId = kind === "twin" ? (item.twinQuestionId as number) : item.questionId;
    const key = `${kind}:${quizId}`;
    const block = blocks.get(key) ?? {
      kind,
      quizId,
      // The original quiz: the student knows the twins by what they missed.
      title: item.quizTitle,
      questionIds: [],
      inExam: false,
    };
    if (!block.questionIds.includes(questionId)) block.questionIds.push(questionId);
    block.inExam ||= inExamRange(item, examFocus);
    blocks.set(key, block);
  }
  const later = open
    .filter((item) => Date.parse(item.dueAt) > now)
    .map((item) => item.dueAt)
    .sort();
  return {
    total: due.length,
    blocks: [...blocks.values()],
    waitingTwins,
    nextDueAt: later[0] ?? null,
  };
}

export interface LoopTopic {
  topic: string;
  courseId: string | null;
  /** Not graduated yet. */
  remaining: number;
  dueNow: number;
  retry: number;
  twin: number;
  graduated: number;
  /** Misses counted across every round, graduated questions included. */
  misses: number;
  inExam: boolean;
}

/** The wrong-answer note grouped by topic (per course), exam-range and most-remaining first. */
export function groupLoopByTopic(
  items: LoopItemView[],
  examFocus: ExamFocus,
  now = Date.now(),
): LoopTopic[] {
  const topics = new Map<string, LoopTopic>();
  for (const item of items) {
    const key = `${item.courseId ?? ""}:${item.topic}`;
    const topic = topics.get(key) ?? {
      topic: item.topic,
      courseId: item.courseId,
      remaining: 0,
      dueNow: 0,
      retry: 0,
      twin: 0,
      graduated: 0,
      misses: 0,
      inExam: false,
    };
    topic.misses += item.misses;
    if (item.stage === "graduated") topic.graduated++;
    else {
      topic.remaining++;
      topic[item.stage]++;
      if (Date.parse(item.dueAt) <= now) topic.dueNow++;
      topic.inExam ||= inExamRange(item, examFocus);
    }
    topics.set(key, topic);
  }
  return [...topics.values()].sort(
    (a, b) =>
      Number(b.inExam) - Number(a.inExam) ||
      b.dueNow - a.dueNow ||
      b.remaining - a.remaining ||
      b.misses - a.misses ||
      a.topic.localeCompare(b.topic, "ko"),
  );
}
