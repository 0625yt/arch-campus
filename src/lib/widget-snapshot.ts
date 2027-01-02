import type { SemesterTerm } from "@/lib/academic";
import { addDaysToDateKey, dateKeyToDayNumber, kstDateKey, kstDateKeyToIso } from "@/lib/kst";
import { buildTimetable, type CourseLike, type Weekday } from "@/lib/timetable-grid";

/** Home-screen widget snapshot handed to the native shell. Contract: v1. Never add ids or secrets. */
export interface WidgetSnapshot {
  version: 1;
  generatedAt: string;
  dateKey: string;
  termLabel: string | null;
  classes: WidgetClass[];
  reviewDue: number;
  /** First question of today's review, question text only (never choices or answers). */
  reviewQuestion: WidgetReviewQuestion | null;
  deadlines: WidgetDeadline[];
  exam: { title: string; date: string } | null;
}

export interface WidgetReviewQuestion {
  topic: string;
  text: string;
}

export interface WidgetClass {
  weekday: Weekday;
  start: number;
  end: number;
  name: string;
  room: string | null;
  color: string | null;
}

export interface WidgetDeadline {
  title: string;
  dueAt: string;
  kind: string;
}

export interface WidgetCourseInput extends CourseLike {
  category?: string;
}

export interface WidgetEventInput {
  kind: string;
  title: string;
  startsAt: string;
  allDay: boolean;
}

export const WIDGET_MAX_CLASSES = 60;
export const WIDGET_MAX_DEADLINES = 3;
export const WIDGET_DEADLINE_WINDOW_DAYS = 14;
export const WIDGET_EXAM_WINDOW_DAYS = 60;
export const WIDGET_QUESTION_MAX = 90;
export const WIDGET_TOPIC_MAX = 20;

/**
 * Question text short enough for a lock-screen widget: math delimiters and markdown marks
 * dropped, whitespace collapsed, cut at a word with an ellipsis.
 */
export function widgetQuestionText(stem: string, max = WIDGET_QUESTION_MAX): string {
  const plain = stem
    .replace(/\$\$?|\\[()[\]]/g, "")
    .replace(/\*\*|__|`|^[#>]+\s*/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const chars = Array.from(plain);
  if (chars.length <= max) return plain;
  const cut = chars.slice(0, max - 1).join("");
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

function widgetReviewQuestion(
  input: { topic: string; stem: string } | null | undefined,
): WidgetReviewQuestion | null {
  if (!input) return null;
  const text = widgetQuestionText(input.stem);
  if (!text) return null;
  const topic = widgetQuestionText(input.topic, WIDGET_TOPIC_MAX);
  return { topic: topic || "오늘 복습", text };
}

const WEEKDAY_ORDER: Record<Weekday, number> = {
  MON: 0,
  TUE: 1,
  WED: 2,
  THU: 3,
  FRI: 4,
  SAT: 5,
  SUN: 6,
};

const DAY_MS = 24 * 60 * 60 * 1000;

export function widgetTermLabel(year: number, term: SemesterTerm): string {
  switch (term) {
    case "spring":
      return `${year} 1학기`;
    case "fall":
      return `${year} 2학기`;
    case "summer":
      return `${year} 여름학기`;
    case "winter":
      return `${year} 겨울학기`;
  }
}

/** Last instant (exclusive) of the KST day containing `now`. */
export function endOfKstDayIso(now: Date): string {
  return kstDateKeyToIso(addDaysToDateKey(kstDateKey(now), 1));
}

export function buildWidgetSnapshot(input: {
  courses: WidgetCourseInput[];
  events: WidgetEventInput[];
  /** Number of review cards due today (KST), already counted by the caller. */
  reviewDue: number;
  /** First question of today's review, if any. */
  reviewQuestion?: { topic: string; stem: string } | null;
  now: Date;
  termLabel: string | null;
}): WidgetSnapshot {
  const { now } = input;
  const dateKey = kstDateKey(now);

  const classes = buildTimetable(
    input.courses.filter((course) => !course.category || course.category === "semester"),
  )
    .slots.map(
      (s): WidgetClass => ({
        weekday: s.slot.weekday,
        start: s.slot.startMinute,
        end: s.slot.endMinute,
        name: s.courseName,
        room: s.location?.trim() || null,
        color: s.color || null,
      }),
    )
    .sort(
      (a, b) =>
        WEEKDAY_ORDER[a.weekday] - WEEKDAY_ORDER[b.weekday] || a.start - b.start || a.end - b.end,
    )
    .slice(0, WIDGET_MAX_CLASSES);

  const nowMs = now.getTime();
  const deadlineEnd = nowMs + WIDGET_DEADLINE_WINDOW_DAYS * DAY_MS;
  const deadlines = input.events
    .filter((event) => event.kind !== "class" && Number.isFinite(Date.parse(event.startsAt)))
    // An all-day deadline is due at the end of its KST day.
    .map((event) => ({
      event,
      at: event.allDay
        ? Date.parse(endOfKstDayIso(new Date(event.startsAt))) - 60_000
        : Date.parse(event.startsAt),
    }))
    .filter(({ at }) => Number.isFinite(at) && at >= nowMs && at <= deadlineEnd)
    .sort((a, b) => a.at - b.at)
    .slice(0, WIDGET_MAX_DEADLINES)
    .map(
      ({ event, at }): WidgetDeadline => ({
        title: event.title,
        dueAt: new Date(at).toISOString(),
        kind: event.kind,
      }),
    );

  const today = dateKeyToDayNumber(dateKey);
  const exams = input.events
    .filter((event) => event.kind === "exam" && Number.isFinite(Date.parse(event.startsAt)))
    .map((event) => ({ event, at: Date.parse(event.startsAt), date: kstDateKey(event.startsAt) }))
    .filter(({ date }) => {
      const diff = dateKeyToDayNumber(date) - today;
      return diff >= 0 && diff <= WIDGET_EXAM_WINDOW_DAYS;
    })
    .sort((a, b) => a.at - b.at);
  const exam = exams[0] ? { title: exams[0].event.title, date: exams[0].date } : null;

  return {
    version: 1,
    generatedAt: now.toISOString(),
    dateKey,
    termLabel: input.termLabel,
    classes,
    reviewDue: Math.max(0, Math.floor(input.reviewDue)),
    reviewQuestion: input.reviewDue > 0 ? widgetReviewQuestion(input.reviewQuestion) : null,
    deadlines,
    exam,
  };
}
