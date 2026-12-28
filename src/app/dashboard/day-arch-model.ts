import { type ArchTone, archTone } from "@/lib/course-arch";
import type { EventView } from "@/lib/data/events";
import { calendarDayHref, studyTargetTime } from "@/lib/format-event";
import {
  addDaysToDateKey,
  dateKeyToDayNumber,
  kstDateKey,
  kstDateKeyToIso,
  kstParts,
  weekdayOfDateKey,
} from "@/lib/kst";
import { eventKindLabel, kstMinuteOfDay, type SemesterCourse, slotsForWeekday } from "./home-model";

/** An arch holds this many stones. Past that, the last stone gathers the rest of the day. */
export const MOST_STONES = 8;
const DAY_END = 24 * 60;
/** Something that runs past midnight still belongs to the night it began. */
const NIGHT_END = 6 * 60;
/** A longer all-day event (a vacation, a season) would put the same stone on every day. */
const LONGEST_SPAN_DAYS = 7;

export interface Plan {
  key: string;
  kind: EventView["kind"];
  name: string;
  /** Minutes of the day. All-day plans start at -1. */
  start: number;
  end: number;
  allDay: boolean;
  /** A deadline is a moment, so it has no length. */
  due: boolean;
  tone: ArchTone;
  place: string | null;
  courseId: string | null;
  href: string;
  past: boolean;
  current: boolean;
  /** The plan this one shares time with, for how many minutes, and whether this one began later. */
  clash: { name: string; minutes: number; later: boolean } | null;
}

export interface Day {
  key: string;
  weekday: number;
  day: number;
  month: number;
  isToday: boolean;
  plans: Plan[];
}

/** What stands in the arch: a plan, or the stone that gathers the ones without room. */
export type Stone = { plan: Plan; rest?: undefined } | { plan?: undefined; rest: Plan[] };

/**
 * The seven days on screen, Monday first. On Sunday the week behind is over, so today leads the
 * coming one.
 */
export function weekDateKeys(now: Date): string[] {
  const today = kstDateKey(now);
  const weekday = weekdayOfDateKey(today);
  const first = addDaysToDateKey(today, weekday === 0 ? 0 : 1 - weekday);
  return Array.from({ length: 7 }, (_, i) => addDaysToDateKey(first, i));
}

/** The time range the home reads events for. */
export function weekRange(now: Date): { fromIso: string; toIso: string } {
  const keys = weekDateKeys(now);
  return {
    fromIso: kstDateKeyToIso(keys[0]),
    toIso: kstDateKeyToIso(addDaysToDateKey(keys[6], 1)),
  };
}

type Slice = Pick<Plan, "start" | "end" | "allDay" | "due">;

/** The part of an event that falls on one day, or null. */
export function eventOnDay(event: EventView, dateKey: string): Slice | null {
  const due = event.kind === "assignment";
  const startsAt = studyTargetTime(event);
  const first = kstDateKey(startsAt);
  const point = { start: kstMinuteOfDay(new Date(startsAt)), allDay: false };
  if (due || !event.endsAt || Date.parse(event.endsAt) <= Date.parse(startsAt)) {
    if (first !== dateKey) return null;
    return event.allDay
      ? { start: -1, end: -1, allDay: true, due }
      : { ...point, end: point.start, due };
  }

  // A clock time ends before it: midnight belongs to the day before. An all-day range names its
  // last day, whatever the hour stored with it, as in the calendar.
  const endsAt = new Date(Date.parse(event.endsAt) - (event.allDay ? 0 : 1));
  const last = kstDateKey(endsAt);
  if (dateKey < first || dateKey > last) return null;
  const length = dateKeyToDayNumber(last) - dateKeyToDayNumber(first) + 1;
  if (length > LONGEST_SPAN_DAYS && dateKey !== first) return null;
  const whole = { start: -1, end: -1, allDay: true, due };
  if (event.allDay) return whole;
  const lastMinute = kstMinuteOfDay(endsAt) + 1;
  const sameNight = length === 2 && lastMinute <= NIGHT_END;
  if (dateKey === first)
    return {
      ...point,
      end: first === last ? lastMinute : sameNight ? DAY_END + lastMinute : DAY_END,
      due,
    };
  if (dateKey < last) return whole;
  return lastMinute <= NIGHT_END ? null : { start: 0, end: lastMinute, allDay: false, due };
}

/** Same order as the calendar's colours: the event's own, then its course, then its kind. */
function eventTone(event: EventView): ArchTone {
  if (event.color) return archTone(event.title, event.color);
  if (event.courseName) return archTone(event.courseName, event.courseColor);
  return KIND_TONE[event.kind];
}
const KIND_TONE: Record<EventView["kind"], ArchTone> = {
  exam: "red",
  assignment: "orange",
  presentation: "blue",
  class: "green",
  etc: "purple",
};

/** Every class and event of the week, day by day. `dated` is false for another term's timetable. */
export function buildWeek(
  courses: SemesterCourse[],
  events: EventView[],
  now: Date,
  dated = true,
): Day[] {
  const today = kstDateKey(now);
  const nowMinute = kstMinuteOfDay(now);
  const nowDay = dateKeyToDayNumber(today);
  return weekDateKeys(now).map((key) => {
    const weekday = weekdayOfDateKey(key);
    const { month, day } = kstParts(kstDateKeyToIso(key));
    const plans: Plan[] = slotsForWeekday(courses, weekday).map((slot) => ({
      key: `class-${slot.courseId}-${slot.startMinute}`,
      kind: "class",
      name: slot.courseName,
      start: slot.startMinute,
      end: slot.endMinute,
      allDay: false,
      due: false,
      tone: archTone(slot.courseName, slot.color),
      place: slot.location,
      courseId: slot.courseId,
      href: `/dashboard/study/${encodeURIComponent(slot.courseId)}`,
      past: false,
      current: false,
      clash: null,
    }));
    if (dated) {
      for (const event of events) {
        if (event.kind === "class") continue; // The timetable already has it.
        const slice =
          eventOnDay(event, key) ?? (key === today ? stillOn(event, now, nowMinute) : null);
        if (!slice) continue;
        plans.push({
          ...slice,
          key: `event-${event.id}`,
          kind: event.kind,
          name: event.title,
          tone: eventTone(event),
          place: event.location ?? event.courseName,
          courseId: event.courseId,
          href: calendarDayHref(kstDateKeyToIso(key, "12:00")),
          past: false,
          current: false,
          clash: null,
        });
      }
    }
    plans.sort((a, b) => a.start - b.start || a.end - b.end);
    markClashes(plans);
    if (dated) {
      for (const plan of plans) {
        // Without an end, give a plan an hour before calling it over.
        const over = plan.due || plan.end > plan.start ? plan.end : plan.start + 60;
        // Counted from this day's midnight, so a night that runs into the next day stays on.
        const minute = nowMinute + (nowDay - dateKeyToDayNumber(key)) * DAY_END;
        plan.past = plan.allDay ? key < today : over <= minute;
        plan.current = !plan.allDay && !plan.due && plan.start <= minute && minute < over;
      }
    }
    return { key, weekday, month, day, isToday: dated && key === today, plans };
  });
}

/** A night that began yesterday and is not over yet. It leaves today's arch when it ends. */
function stillOn(event: EventView, now: Date, nowMinute: number): Slice | null {
  if (event.allDay || event.kind === "assignment" || !event.endsAt) return null;
  const left = Math.ceil((Date.parse(event.endsAt) - now.getTime()) / 60_000);
  if (Date.parse(studyTargetTime(event)) > now.getTime() || left <= 0) return null;
  return { start: 0, end: nowMinute + left, allDay: false, due: false };
}

function markClashes(plans: Plan[]) {
  let longest: Plan | null = null;
  for (const plan of plans) {
    if (plan.allDay || plan.end <= plan.start) continue;
    if (longest && plan.start < longest.end) {
      const minutes = Math.min(longest.end, plan.end) - plan.start;
      plan.clash = { name: longest.name, minutes, later: true };
      // Both sides say so: the first one is usually the plan on screen.
      longest.clash ??= { name: plan.name, minutes, later: false };
    }
    if (!longest || plan.end > longest.end) longest = plan;
  }
}

/** What is on, else the first with a time that is not over. After that, the last that ended. */
export function nextPlan(day: Day): Plan | null {
  const { plans } = day;
  return (
    plans.find((p) => p.current) ??
    plans.find((p) => !p.past && !p.allDay) ??
    plans.find((p) => !p.past) ??
    plans[day.isToday ? plans.length - 1 : 0] ??
    null
  );
}

/** The last plan of the day keeps the screen this long, for its recording and materials. */
const LAST_PLAN_GRACE = 60;

/** The next day with plans in this week, once every plan of today is over. */
export function dayAhead(week: Day[], now: Date): Day | undefined {
  const index = week.findIndex((day) => day.isToday);
  const today = week[index];
  if (!today?.plans.length || !today.plans.every((plan) => plan.past)) return;
  const over = Math.max(...today.plans.map((plan) => plan.end));
  if (kstMinuteOfDay(now) < over + LAST_PLAN_GRACE) return;
  return week.slice(index + 1).find((day) => day.plans.length > 0);
}

/**
 * At most eight stones, always with the next plan among them. `held` is the stone with the
 * keyboard focus: it stays when the window would move on without it.
 */
export function stonesOf(day: Day, held?: string | null): Stone[] {
  const { plans } = day;
  if (plans.length <= MOST_STONES) return plans.map((plan) => ({ plan }));
  const shown = MOST_STONES - 1;
  const upcoming = nextPlan(day);
  const next = upcoming ? plans.indexOf(upcoming) : 0;
  let from = Math.min(Math.max(0, next - 1), plans.length - shown);
  const kept = plans.findIndex((plan) => plan.key === held);
  if (kept >= 0) from = Math.max(kept - shown + 1, Math.min(from, kept));
  return [
    ...plans.slice(from, from + shown).map((plan) => ({ plan })),
    { rest: [...plans.slice(0, from), ...plans.slice(from + shown)] },
  ];
}

/** "9:00". Midnight at the end of a day is 24:00, and later belongs to the next day. */
export function clock(minute: number): string {
  if (minute > DAY_END) return `다음 날 ${clock(minute - DAY_END)}`;
  return `${Math.floor(minute / 60)}:${String(minute % 60).padStart(2, "0")}`;
}

export function planTime(plan: Plan): string {
  if (plan.allDay) return plan.due ? "자정까지" : "종일";
  if (plan.due) return `${clock(plan.start)}까지`;
  return plan.end > plan.start ? `${clock(plan.start)}~${clock(plan.end)}` : clock(plan.start);
}

/** The full sentence a screen reader hears for a stone. */
export function planLabel(plan: Plan): string {
  return [
    eventKindLabel(plan.kind),
    plan.name,
    plan.due || plan.end <= plan.start
      ? planTime(plan)
      : `${clock(plan.start)}부터 ${clock(plan.end)}까지`,
    plan.place,
    plan.clash && `${plan.clash.name} 일정과 ${plan.clash.minutes}분 겹침`,
    plan.current && (plan.kind === "class" ? "지금 수업" : "지금"),
    plan.past && "끝남",
  ]
    .filter(Boolean)
    .join(", ");
}

/** Advance width in Pretendard at our letter spacing, in em. */
function wide(text: string): number {
  let em = 0;
  for (const ch of text) em += ch === " " ? 0.2 : /[ -~]/.test(ch) ? 0.54 : 0.83;
  return em;
}

/** A word too wide for its line, cut into even parts: "데이터 / 베이스", not "데이터베이 / 스". */
function evenParts(word: string, room: number): string[] {
  const chars = [...word];
  for (let count = 1; count < chars.length; count++) {
    const size = Math.ceil(chars.length / count);
    const parts: string[] = [];
    for (let i = 0; i < chars.length; i += size) parts.push(chars.slice(i, i + size).join(""));
    if (parts.every((part) => wide(part) <= room)) return parts;
  }
  return chars;
}

function wrap(name: string, room: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of name.trim().split(/\s+/)) {
    const longer = line ? `${line} ${word}` : word;
    if (wide(longer) <= room) {
      line = longer;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    const parts = evenParts(word, room);
    line = parts.pop() ?? "";
    lines.push(...parts);
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Sets a name on a stone face as large as it fits. A name too long even at the smallest size keeps
 * its first whole words, never part of one; the text under the arch always has all of it.
 * `whole` tells which of the two it is.
 */
export function fitName(
  name: string,
  face: { width: number; height: number },
  size: { max: number; min: number; lineHeight?: number },
): { size: number; lines: string[]; whole: boolean } {
  const lineHeight = size.lineHeight ?? 1.16;
  const words = name.trim().split(/\s+/);
  const longestWord = Math.max(...words.map(wide));
  let broken: { size: number; lines: string[]; whole: boolean } | null = null;
  const fits = (lines: string[], px: number) => lines.length * px * lineHeight <= face.height;
  for (let px = size.max; px >= size.min; px -= 0.5) {
    if (longestWord * px > face.width * 0.92) {
      // Keep looking: a slightly smaller size beats a word cut in two.
      const lines = wrap(name, face.width / px);
      if (!broken && fits(lines, px)) broken = { size: px, lines, whole: true };
      continue;
    }
    // Two short lines sit better on a stone than one that runs from edge to edge.
    for (const share of [0.75, 0.86]) {
      const lines = wrap(name, Math.max((face.width * share) / px, longestWord));
      if (fits(lines, px)) return { size: px, lines, whole: true };
    }
  }
  if (broken) return broken;
  for (let count = words.length - 1; count > 0; count--) {
    const lines = wrap(words.slice(0, count).join(" "), face.width / size.min);
    if (fits(lines, size.min)) return { size: size.min, lines, whole: false };
  }
  return { size: size.min, lines: [], whole: false };
}
