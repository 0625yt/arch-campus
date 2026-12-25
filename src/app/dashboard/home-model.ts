import type { EventView } from "@/lib/data/events";
import { calendarDayHref, studyTargetTime } from "@/lib/format-event";
import { dateKeyToDayNumber, kstDateKey, kstParts, kstTimeLabel } from "@/lib/kst";
import { buildTimetable, type CourseLike, type Weekday } from "@/lib/timetable-grid";

/** One class meeting of the current KST day. */
export interface DaySlot {
  courseId: string;
  courseName: string;
  location: string | null;
  color: string | null;
  startMinute: number;
  endMinute: number;
  startLabel: string;
  endLabel: string;
}

export type SkyScene = "morning" | "class" | "after" | "gap" | "evening";

export type NowState =
  | { kind: "before"; slot: DaySlot; minutesUntil: number }
  | {
      kind: "during";
      slot: DaySlot;
      elapsed: number;
      remaining: number;
      progress: number;
    }
  | {
      kind: "after";
      slot: DaySlot;
      minutesSince: number;
      /** Later class today, so a short break can still hold a study suggestion. */
      next: DaySlot | null;
      minutesUntilNext: number | null;
    }
  | { kind: "gap"; next: DaySlot; minutesFree: number }
  | { kind: "tomorrow"; slot: DaySlot }
  | { kind: "none" };

/** A class ended less than this long ago still counts as "just finished". */
export const AFTER_CLASS_WINDOW_MIN = 90;
/** Free gaps shorter than this are not worth a row in the day flow. */
export const MIN_GAP_MIN = 30;

const JS_DAY_TO_WEEKDAY: Weekday[] = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

export function kstMinuteOfDay(now: Date): number {
  const p = kstParts(now);
  return p.hour * 60 + p.minute;
}

type SemesterCourse = CourseLike & { category?: string };

function slotsForWeekday(courses: SemesterCourse[], weekday: Weekday): DaySlot[] {
  return buildTimetable(courses.filter((c) => !c.category || c.category === "semester"))
    .slots.filter((s) => s.slot.weekday === weekday)
    .map((s) => ({
      courseId: s.courseId,
      courseName: s.courseName,
      location: s.location,
      color: s.color,
      startMinute: s.slot.startMinute,
      endMinute: s.slot.endMinute,
      startLabel: s.slot.startLabel,
      endLabel: s.slot.endLabel,
    }))
    .sort((a, b) => a.startMinute - b.startMinute || a.endMinute - b.endMinute);
}

export function todaySlots(courses: SemesterCourse[], now: Date): DaySlot[] {
  return slotsForWeekday(courses, JS_DAY_TO_WEEKDAY[kstParts(now).weekday]);
}

export function tomorrowSlots(courses: SemesterCourse[], now: Date): DaySlot[] {
  return slotsForWeekday(courses, JS_DAY_TO_WEEKDAY[(kstParts(now).weekday + 1) % 7]);
}

export function deriveNowState(courses: SemesterCourse[], now: Date): NowState {
  const slots = todaySlots(courses, now);
  const nowMin = kstMinuteOfDay(now);

  const current = slots.find((s) => nowMin >= s.startMinute && nowMin < s.endMinute);
  if (current) {
    const total = current.endMinute - current.startMinute;
    const elapsed = nowMin - current.startMinute;
    return {
      kind: "during",
      slot: current,
      elapsed,
      remaining: current.endMinute - nowMin,
      progress: Math.min(1, Math.max(0, elapsed / total)),
    };
  }

  const ended = slots.filter((s) => s.endMinute <= nowMin);
  const lastEnded = ended.length ? ended[ended.length - 1] : null;
  if (lastEnded && nowMin - lastEnded.endMinute <= AFTER_CLASS_WINDOW_MIN) {
    const later = slots.find((s) => s.startMinute > nowMin) ?? null;
    return {
      kind: "after",
      slot: lastEnded,
      minutesSince: nowMin - lastEnded.endMinute,
      next: later,
      minutesUntilNext: later ? later.startMinute - nowMin : null,
    };
  }

  const next = slots.find((s) => s.startMinute > nowMin);
  if (next) {
    return lastEnded
      ? { kind: "gap", next, minutesFree: next.startMinute - nowMin }
      : { kind: "before", slot: next, minutesUntil: next.startMinute - nowMin };
  }

  const tomorrow = tomorrowSlots(courses, now)[0];
  return tomorrow ? { kind: "tomorrow", slot: tomorrow } : { kind: "none" };
}

export function skySceneFor(state: NowState, now: Date): SkyScene {
  switch (state.kind) {
    case "during":
      return "class";
    case "after":
      return "after";
    case "gap":
      return "gap";
    case "before":
      return "morning";
    default:
      return kstParts(now).hour >= 17 || kstParts(now).hour < 5 ? "evening" : "morning";
  }
}

/** "1:40" for an hour or more, "25분" below. */
export function formatCountdownBig(minutes: number): string {
  if (minutes >= 60) {
    const h = Math.floor(minutes / 60);
    return `${h}:${String(minutes % 60).padStart(2, "0")}`;
  }
  return `${Math.max(0, minutes)}분`;
}

/** "1시간 45분", "50분", "2시간". */
export function formatSpan(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}분`;
  return m === 0 ? `${h}시간` : `${h}시간 ${m}분`;
}

/** "오전 9시", "오후 1시 30분". */
export function formatKoreanClock(minuteOfDay: number): string {
  const h24 = Math.floor(minuteOfDay / 60);
  const m = minuteOfDay % 60;
  const period = h24 < 12 ? "오전" : "오후";
  const h = h24 % 12 === 0 ? 12 : h24 % 12;
  return m === 0 ? `${period} ${h}시` : `${period} ${h}시 ${m}분`;
}

export interface FlowRow {
  key: string;
  type: "class" | "event" | "free" | "now";
  /** Display label of the time column ("09:00", "종일", "지금"). */
  time: string;
  title: string;
  detail: string | null;
  href: string | null;
  past: boolean;
  current: boolean;
  startMinute: number;
  endMinute: number;
  /** What the row stands for, so the list can pick an icon. */
  kind: EventView["kind"] | null;
  courseName: string | null;
  color: string | null;
}

const KIND_LABEL: Partial<Record<EventView["kind"], string>> = {
  exam: "시험",
  assignment: "과제",
  presentation: "발표",
};

export function eventKindLabel(kind: EventView["kind"]): string | null {
  return KIND_LABEL[kind] ?? null;
}

/** Today's classes and events in time order, with free gaps and a now-line. */
export function buildDayFlow(courses: SemesterCourse[], events: EventView[], now: Date): FlowRow[] {
  const nowMin = kstMinuteOfDay(now);
  const todayKey = kstDateKey(now);

  type Item = Omit<FlowRow, "past" | "current">;
  const items: Item[] = [];
  for (const s of todaySlots(courses, now)) {
    items.push({
      key: `class-${s.courseId}-${s.startMinute}`,
      type: "class",
      time: s.startLabel,
      title: s.courseName,
      detail: [s.endLabel && `${s.endLabel}까지`, s.location].filter(Boolean).join(", ") || null,
      href: `/dashboard/study/${encodeURIComponent(s.courseId)}`,
      startMinute: s.startMinute,
      endMinute: s.endMinute,
      kind: "class",
      courseName: s.courseName,
      color: s.color,
    });
  }
  for (const e of events) {
    if (e.kind === "class") continue;
    const target = studyTargetTime(e);
    if (kstDateKey(target) !== todayKey) continue;
    const startMinute = e.allDay ? -1 : kstParts(target).hour * 60 + kstParts(target).minute;
    const sameDayEnd =
      !e.allDay && e.endsAt && kstDateKey(e.endsAt) === todayKey
        ? kstParts(e.endsAt).hour * 60 + kstParts(e.endsAt).minute
        : startMinute;
    const label = eventKindLabel(e.kind);
    items.push({
      key: `event-${e.id}`,
      type: "event",
      time: e.allDay ? "종일" : kstTimeLabel(target),
      title: label ? `${label} ${e.title}` : e.title,
      detail: [e.courseName, e.location].filter(Boolean).join(", ") || null,
      href: calendarDayHref(target),
      startMinute,
      endMinute: Math.max(startMinute, sameDayEnd),
      kind: e.kind,
      courseName: e.courseName,
      color: e.color ?? e.courseColor,
    });
  }
  items.sort((a, b) => a.startMinute - b.startMinute || a.endMinute - b.endMinute);

  const rows: FlowRow[] = [];
  let reach = -1;
  let nowLineDone = false;
  const pushNowLine = () => {
    rows.push({
      key: "now-line",
      type: "now",
      time: "지금",
      title: "",
      detail: null,
      href: null,
      past: false,
      current: true,
      startMinute: nowMin,
      endMinute: nowMin,
      kind: null,
      courseName: null,
      color: null,
    });
    nowLineDone = true;
  };

  for (const item of items) {
    const timed = item.startMinute >= 0;
    if (timed && reach >= 0) {
      const gap = item.startMinute - reach;
      // A deadline is a point in time, not a place to be: the hours before a
      // 23:59 due time are not "free time" worth a row.
      const hasDuration = item.endMinute > item.startMinute;
      if (gap >= MIN_GAP_MIN && hasDuration) {
        const inGap = nowMin >= reach && nowMin < item.startMinute;
        if (inGap) nowLineDone = true;
        rows.push({
          key: `free-${reach}`,
          type: "free",
          time: inGap ? "지금" : `${pad(Math.floor(reach / 60))}:${pad(reach % 60)}`,
          // Inside the gap the now card already counts down; say the same remaining time here
          // instead of the gap's full length, so the screen shows one number for "now".
          title: inGap
            ? `빈 시간 ${formatSpan(item.startMinute - nowMin)} 남음`
            : `빈 ${formatSpan(gap)}`,
          detail: null,
          href: null,
          past: nowMin >= item.startMinute,
          current: inGap,
          startMinute: reach,
          endMinute: item.startMinute,
          kind: null,
          courseName: null,
          color: null,
        });
      } else if (!nowLineDone && nowMin >= reach && nowMin < item.startMinute) {
        pushNowLine();
      }
    }
    const isCurrent =
      timed &&
      (item.endMinute > item.startMinute
        ? nowMin >= item.startMinute && nowMin < item.endMinute
        : false);
    if (isCurrent) nowLineDone = true;
    const past = timed ? item.endMinute <= nowMin : false;
    rows.push({
      ...item,
      time: isCurrent ? "지금" : item.time,
      past,
      current: isCurrent,
    });
    if (timed) reach = Math.max(reach, item.endMinute, item.startMinute);
  }
  return rows;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export interface Deadline {
  id: string;
  kind: EventView["kind"];
  kindLabel: string;
  title: string;
  days: number;
  dDay: string;
  when: string;
  place: string | null;
  href: string;
  /** Calendar-leaf parts: "월", 28, "10:30". */
  weekday: string;
  day: number;
  time: string;
}

const WEEKDAY_KO = ["일", "월", "화", "수", "목", "금", "토"];

/** The next exams, assignments and presentations (today included). */
export function buildDeadlines(events: EventView[], now: Date, limit = 3): Deadline[] {
  const todayKey = kstDateKey(now);
  return events
    .filter((e) => {
      if (!eventKindLabel(e.kind)) return false;
      const target = studyTargetTime(e);
      // A timed deadline that already passed today is no longer "upcoming".
      return e.allDay ? kstDateKey(target) >= todayKey : new Date(target) >= now;
    })
    .sort((a, b) => studyTargetTime(a).localeCompare(studyTargetTime(b)))
    .slice(0, limit)
    .map((e) => {
      const target = studyTargetTime(e);
      const days = dateKeyToDayNumber(kstDateKey(target)) - dateKeyToDayNumber(todayKey);
      const p = kstParts(target);
      return {
        id: e.id,
        kind: e.kind,
        kindLabel: eventKindLabel(e.kind) ?? "",
        title: e.title,
        days,
        dDay: days === 0 ? "오늘" : `D-${days}`,
        when: `${p.month}월 ${p.day}일 ${WEEKDAY_KO[p.weekday]} ${e.allDay ? "종일" : kstTimeLabel(target)}`,
        place: e.location ?? e.courseName,
        href: calendarDayHref(target),
        weekday: WEEKDAY_KO[p.weekday],
        day: p.day,
        time: e.allDay ? "종일" : kstTimeLabel(target),
      };
    });
}
