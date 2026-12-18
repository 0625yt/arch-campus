import {
  type CalendarRepeatFrequency,
  calendarRepeatEndDates,
  calendarRepeatFrequencies,
} from "./calendar-repetition";
import { addDaysToDateKey, dateKeyToDayNumber, kstDateKey, weekdayOfDateKey } from "./kst";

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
    `오늘은 ${today}(${WEEKDAY_KO[weekdayOfDateKey(today)]}) (KST, UTC+09:00).`,
    `내일 ${addDaysToDateKey(today, 1)}, 모레 ${addDaysToDateKey(today, 2)}.`,
    "주는 월요일에 시작한다. 날짜는 아래 달력에서 골라 쓴다.",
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

export interface ParsedRepeat {
  frequency: CalendarRepeatFrequency;
  until: string;
}

/** Keeps a model's repeat only when it names a known frequency, and clamps the end date. */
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
  const day = dateKeyToDayNumber(until);
  if (!Number.isFinite(day) || day < dateKeyToDayNumber(min) || day > dateKeyToDayNumber(max)) {
    return { frequency, until: suggested };
  }
  return { frequency, until };
}

// Same choices as the event form's reminder field.
const REMINDER_CHOICES = [0, 10, 30, 60, 1440, 4320, 10080];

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
