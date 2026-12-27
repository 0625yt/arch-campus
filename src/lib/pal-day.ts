import { type DaySlot, formatSpan, kstMinuteOfDay } from "@/app/dashboard/home-model";
import type { EventView } from "@/lib/data/events";
import { studyTargetTime } from "@/lib/format-event";
import { addDaysToDateKey, dateKeyToDayNumber, kstDateKey, kstDateKeyToIso } from "@/lib/kst";
import type { PalDay } from "./pal";

const HOUR_MS = 60 * 60 * 1000;
/** An exam this many days away (or closer) counts as exam season. */
const EXAM_DAYS = 3;
/** Reviewing this many days in a row lights the flame. */
const STREAK_DAYS = 3;
/** How far back reviews are read; a streak past this is not counted exactly. */
export const STREAK_LOOKBACK = 14;
/** A shorter break between classes is just walking to the next room. */
const MIN_GAP_MIN = 30;
/** How long an exam or a plan saved without an end is taken to last. */
const UNTIMED_MS = 3 * HOUR_MS;

type PalEvent = Pick<EventView, "kind" | "title" | "startsAt" | "endsAt" | "allDay">;
export type PalClass = Pick<DaySlot, "courseName" | "startMinute" | "endMinute">;

/**
 * Today's classes. A course whose classes are on the calendar follows the calendar, where one
 * meeting can be moved or cancelled; any other course follows its weekly timetable.
 */
export function classesOn(
  today: string,
  weekly: (PalClass & Pick<DaySlot, "courseId">)[],
  events: Pick<
    EventView,
    "kind" | "title" | "startsAt" | "endsAt" | "allDay" | "courseId" | "courseName"
  >[],
): PalClass[] {
  const onCalendar = events.filter((e) => e.kind === "class");
  const dated = new Set(onCalendar.map((e) => e.courseId));
  const fromCalendar = onCalendar.flatMap((e) => {
    if (e.allDay || !e.endsAt || kstDateKey(e.startsAt) !== today) return [];
    const startMinute = kstMinuteOfDay(new Date(e.startsAt));
    const minutes = (new Date(e.endsAt).getTime() - new Date(e.startsAt).getTime()) / 60000;
    return [{ courseName: e.courseName ?? e.title, startMinute, endMinute: startMinute + minutes }];
  });
  return [...weekly.filter((slot) => !dated.has(slot.courseId)), ...fromCalendar].sort(
    (a, b) => a.startMinute - b.startMinute,
  );
}

export interface PalDayInput {
  now: Date;
  /** Today's classes in time order. */
  slots: PalClass[];
  /** Events from today through EXAM_DAYS ahead. */
  events: PalEvent[];
  reviewedToday: boolean;
  /** Review cards still due now. */
  dueNow: number;
  /** Days in a row with a review, ending today or yesterday. */
  streak: number;
}

/**
 * Picks the one thing the day is about, the most pressing first. Null when nothing stands out:
 * the pal then keeps the form the student chose.
 */
export function readPalDay(input: PalDayInput): PalDay | null {
  const { now, slots, streak } = input;
  const minute = kstMinuteOfDay(now);
  const today = kstDateKey(now);

  const inClass = slots.find((s) => minute >= s.startMinute && minute < s.endMinute);
  if (inClass) return { form: "phones", line: `지금은 ${inClass.courseName} 수업 시간이에요.` };

  const ahead = input.events
    .filter((e) => e.kind !== "class" && e.kind !== "etc")
    .map((e) => {
      const target = studyTargetTime(e);
      const away = (key: string) => dateKeyToDayNumber(key) - dateKeyToDayNumber(today);
      // An all-day item lasts to the end of its day; one that began earlier is still on today.
      const onNow = e.allDay && touches(e, today);
      const days = onNow && e.kind !== "assignment" ? 0 : away(kstDateKey(target));
      const until = e.allDay ? kstDateKeyToIso(addDaysToDateKey(today, days + 1)) : target;
      // A period that began on an earlier day, such as exam week.
      const running = onNow && kstDateKey(e.startsAt) < today;
      return { ...e, days, running, left: new Date(until).getTime() - now.getTime() };
    })
    .filter((e) => e.left > 0)
    .sort((a, b) => a.left - b.left);

  const due = ahead.find(
    (e) => e.kind !== "exam" && (e.allDay ? e.days <= 1 : e.left <= 24 * HOUR_MS),
  );
  const exams = ahead.filter((e) => e.kind === "exam" && e.days <= EXAM_DAYS);
  const exam = exams.find((e) => !e.running) ?? exams[0];
  // An exam today outranks a deadline, a whole exam period does not.
  if (exam && ((exam.days === 0 && !exam.running) || !due)) {
    const when = exam.running
      ? "이어지는 중이에요"
      : exam.days === 0
        ? "오늘이에요"
        : `${exam.days}일 남았어요`;
    return { form: "coffee", line: `${exam.title}, ${when}.` };
  }
  if (due) return { form: "clock", line: `${due.title}, ${dueWhen(due)}.` };

  const next = slots.find((s) => s.startMinute > minute);
  const before = slots.some((s) => s.endMinute <= minute);
  if (next && before && next.startMinute - minute >= MIN_GAP_MIN)
    return {
      form: "toast",
      line: `다음 수업까지 ${formatSpan(next.startMinute - minute)} 비어 있어요.`,
    };

  const plans = input.events.filter((e) => e.kind !== "class" && touches(e, today));
  const allOver = !next && plans.every((e) => !e.allDay && planEnd(e) <= now.getTime());
  if (input.reviewedToday && input.dueNow === 0 && allOver)
    return {
      form: "star",
      line:
        slots.length || plans.length
          ? "오늘 일정과 복습을 다 마쳤어요."
          : "오늘 복습을 다 마쳤어요.",
    };
  if (input.reviewedToday && streak >= STREAK_DAYS)
    return {
      form: "flame",
      line: `${streak > STREAK_LOOKBACK ? "2주 넘게" : `${streak}일째`} 이어서 복습하고 있어요.`,
    };
  if (!slots.length && !plans.length)
    return { form: "cloud", line: "오늘은 일정이 없는 날이에요." };
  return null;
}

function dueWhen(e: { allDay: boolean; days: number; left: number; kind: string }): string {
  if (e.allDay) {
    const day = e.days === 0 ? "오늘" : "내일";
    return e.kind === "presentation" ? `${day}이에요` : `${day}까지예요`;
  }
  const minutes = Math.max(1, Math.round(e.left / 60000));
  return minutes < 60 ? `${minutes}분 남았어요` : `${Math.floor(minutes / 60)}시간 남았어요`;
}

function planEnd(e: PalEvent): number {
  if (e.endsAt) return new Date(e.endsAt).getTime();
  return new Date(e.startsAt).getTime() + (e.kind === "assignment" ? 0 : UNTIMED_MS);
}

/** Whether an event covers any part of a Korean day. */
function touches(e: PalEvent, dateKey: string): boolean {
  const start = kstDateKey(e.startsAt);
  // An end at exactly midnight belongs to the day before.
  const end = e.endsAt ? kstDateKey(new Date(new Date(e.endsAt).getTime() - 1)) : start;
  return start <= dateKey && (end >= dateKey || start === dateKey);
}

/** Days in a row with a review, counted back from today (or from yesterday if none today). */
export function reviewStreak(days: Set<string>, today: string): number {
  let at = days.has(today) ? today : addDaysToDateKey(today, -1);
  let count = 0;
  while (days.has(at)) {
    count += 1;
    at = addDaysToDateKey(at, -1);
  }
  return count;
}
