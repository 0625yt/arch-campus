import {
  type CalendarRepeatFrequency,
  calendarRepeatEndDates,
  calendarRepeatFrequencies,
  calendarRepeatLabels,
} from "./calendar-repetition";
import {
  addDaysToDateKey,
  dateKeyToDayNumber,
  kstDateKey,
  kstDateKeyToIso,
  kstTimeLabel,
  weekdayOfDateKey,
} from "./kst";

const WEEKDAY_KO = ["일", "월", "화", "수", "목", "금", "토"];

/** Monday of the week that holds `dateKey` (Korean speech counts weeks from Monday). */
export function mondayOfDateKey(dateKey: string): string {
  return addDaysToDateKey(dateKey, -((weekdayOfDateKey(dateKey) + 6) % 7));
}

/**
 * Dynamic context for the event parser. Small models get relative dates wrong, so the
 * calendar for this week and the next three is spelled out instead of left to arithmetic.
 */
export function buildEventParseContext(now: Date = new Date()): string {
  const today = kstDateKey(now);
  const monday = mondayOfDateKey(today);
  const names = ["이번 주", "다음 주", "다다음 주", "3주 뒤"];
  const lines = names.map((name, week) => {
    const days = Array.from({ length: 7 }, (_, offset) => {
      const key = addDaysToDateKey(monday, week * 7 + offset);
      return `${key}(${WEEKDAY_KO[weekdayOfDateKey(key)]})`;
    });
    return `- ${name}: ${days.join(" ")}`;
  });
  return [
    `오늘은 ${today}(${WEEKDAY_KO[weekdayOfDateKey(today)]}), 지금은 ${kstTimeLabel(now)} (KST, UTC+09:00).`,
    `내일 ${addDaysToDateKey(today, 1)}, 모레 ${addDaysToDateKey(today, 2)}.`,
    "주는 월요일에 시작한다. 상대 표현(다음 주 화요일 등)의 날짜는 아래 달력에서 골라 쓴다.",
    ...lines,
  ].join("\n");
}

// Jamo glued to the end of a syllable is a phone keyboard slip ("컴공ㅇ 술약속"), and a
// standalone run of ㅋ/ㅎ/ㅠ/ㅜ is laughter or crying. Other jamo words ("ㅇㅇ 동아리") stay.
const GLUED_JAMO = /([\uAC00-\uD7A3])[\u3131-\u318E]+/g;
const EMOTE_JAMO = /(^|\s)[ㅋㅎㅠㅜ]+(?=\s|$)/g;
const KIND_PREFIX =
  /^\s*(?:[[(（【]\s*(?:시험|과제|발표|기타)\s*[\])）】]|(?:시험|과제|발표|기타)\s*[:：])\s*/;

/** Deterministic last pass over a model title: drops stray jamo, kind tags and trailing noise. */
export function tidyEventTitle(raw: string): string {
  const tidy = raw
    .normalize("NFC")
    .replace(GLUED_JAMO, "$1")
    .replace(EMOTE_JAMO, "$1")
    .replace(KIND_PREFIX, "")
    .replace(/[~!?.,·…\s]+$/u, "")
    .replace(/^[~!?.,·…\s]+/u, "")
    .replace(/\s+/g, " ")
    .trim();
  return tidy || raw.trim();
}

/**
 * The instant an all-day draft is saved at. Drafts keep 09:00 as a sort placeholder, but the
 * event form and reminders count an all-day event from 00:00 KST of its date.
 */
export function draftStartsAtForSave(startsAt: string, allDay: boolean): string {
  return allDay ? kstDateKeyToIso(kstDateKey(startsAt)) : new Date(startsAt).toISOString();
}

const SHIFT_DAYS: Partial<Record<CalendarRepeatFrequency, number>> = {
  daily: 1,
  weekly: 7,
  biweekly: 14,
};

/**
 * Days to push a repeat's first date when the model picked today's slot after it already passed
 * ("매주 금요일 오후 5시" typed on Friday at 18:00). The prompt asks for this, but small models
 * skip it, so the server makes sure.
 */
export function passedRepeatShiftDays(
  startsAt: string,
  allDay: boolean,
  frequency: string | undefined,
  now: Date,
): number {
  const days = SHIFT_DAYS[frequency as CalendarRepeatFrequency];
  const start = Date.parse(startsAt);
  if (!days || allDay || !Number.isFinite(start) || start >= now.getTime()) return 0;
  return kstDateKey(start) === kstDateKey(now) ? days : 0;
}

/**
 * Fields for a week-only draft once the user picks its day. A time named with the week
 * ("다음 주 저녁 7시부터 9시까지") is applied; otherwise the day is all-day.
 */
export function weekDayPick(
  dateKey: string,
  weekTime: string | null,
  weekEndTime: string | null,
): { starts_at: string; ends_at: string | null; all_day: boolean; week_only: false } {
  return {
    starts_at: kstDateKeyToIso(dateKey, weekTime ?? "09:00"),
    ends_at: weekTime && weekEndTime ? kstDateKeyToIso(dateKey, weekEndTime) : null,
    all_day: !weekTime,
    week_only: false,
  };
}

export interface ParsedRepeat {
  frequency: CalendarRepeatFrequency;
  until: string;
}

function isRealDateKey(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.toISOString().slice(0, 10) === value;
}

/**
 * Keeps a model's repeat only when it names a known frequency. A missing or impossible end date
 * gets the suggested one; an end before the second occurrence means a single event (null); an
 * end past the longest allowed range is pulled back to it.
 */
export function normalizeRepeat(
  repeat: { frequency: string; until?: string | null } | null | undefined,
  startDateKey: string,
): ParsedRepeat | null {
  if (!repeat) return null;
  const frequency = calendarRepeatFrequencies.find((value) => value === repeat.frequency);
  if (!frequency) return null;
  const { min, max, suggested } = calendarRepeatEndDates(startDateKey, frequency);
  if (!suggested) return null;
  const until = repeat.until ?? "";
  if (!isRealDateKey(until)) return { frequency, until: suggested };
  const day = dateKeyToDayNumber(until);
  if (day < dateKeyToDayNumber(min)) return null;
  if (day > dateKeyToDayNumber(max)) return { frequency, until: max };
  return { frequency, until };
}

// Same choices as the event form's reminder field.
const REMINDER_CHOICES = [0, 10, 30, 60, 1440, 4320, 10080];

export const REMINDER_LABELS: Record<number, string> = {
  0: "시작 시각 알림",
  10: "10분 전 알림",
  30: "30분 전 알림",
  60: "1시간 전 알림",
  1440: "1일 전 알림",
  4320: "3일 전 알림",
  10080: "7일 전 알림",
};

/** "매주 반복 · 2월 12일까지": the end date is shown so a clamped one is never a surprise. */
export function repeatSummary(repeat: ParsedRepeat): string {
  const [, month, day] = repeat.until.split("-").map(Number);
  return `${calendarRepeatLabels[repeat.frequency]} 반복 · ${month}월 ${day}일까지`;
}

/** Reminder minutes the event form can show; anything else is dropped rather than guessed. */
export function normalizeReminder(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  return REMINDER_CHOICES.includes(value) ? value : null;
}

export type DraftEventKind = "exam" | "assignment" | "presentation" | "etc";

/** Same keywords the parser prompt uses, so a typed title gets a kind without a forced choice. */
export function inferEventKind(title: string): DraftEventKind {
  const text = title.toLowerCase();
  // "시험 공부", "발표 준비" are study sessions, not the exam or talk itself.
  if (/공부|준비|스터디|연습/.test(text)) return "etc";
  if (
    /시험|중간고사|기말고사|중간\s*평가|기말\s*평가|퀴즈|\bquiz\b|\bexam\b|\bmidterm\b/.test(text)
  )
    return "exam";
  if (/발표|프레젠테이션|ppt|presentation/.test(text)) return "presentation";
  if (/과제|숙제|리포트|레포트|보고서|워크북|에세이|\bhw\b|homework|assignment/.test(text))
    return "assignment";
  return "etc";
}
