import { addDaysToDateKey, dateKeyToDayNumber, kstDateKey } from "./kst";

export const calendarRepeatFrequencies = [
  "daily",
  "weekly",
  "biweekly",
  "monthly",
  "yearly",
] as const;
export type CalendarRepeatFrequency = (typeof calendarRepeatFrequencies)[number];
export const calendarRepeatLabels: Record<CalendarRepeatFrequency, string> = {
  daily: "매일",
  weekly: "매주",
  biweekly: "격주",
  monthly: "매월",
  yearly: "매년",
};
const repeatDays = { daily: 1, weekly: 7, biweekly: 14 } as const;
const DAY_MS = 86_400_000;

export type EventChangeScope = "this" | "following" | "all";

function occurrenceDate(start: string, frequency: CalendarRepeatFrequency, index: number): string {
  if (frequency !== "monthly" && frequency !== "yearly") {
    return addDaysToDateKey(start, repeatDays[frequency] * index);
  }
  const [year, month, day] = start.split("-").map(Number);
  const monthOffset = month - 1 + index * (frequency === "yearly" ? 12 : 1);
  const lastDay = new Date(Date.UTC(year, monthOffset + 1, 0)).getUTCDate();
  // Every occurrence uses the original day so a short month does not move later dates.
  return new Date(Date.UTC(year, monthOffset, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

export function calendarRepeatEndDates(start: string, frequency: CalendarRepeatFrequency) {
  if (!Number.isFinite(dateKeyToDayNumber(start))) return { min: "", max: "", suggested: "" };
  return {
    min: occurrenceDate(start, frequency, 1),
    max:
      frequency === "daily"
        ? addDaysToDateKey(start, 365)
        : occurrenceDate(start, "yearly", frequency === "yearly" ? 5 : 1),
    suggested:
      frequency === "yearly" || frequency === "monthly"
        ? occurrenceDate(start, frequency, frequency === "yearly" ? 1 : 3)
        : addDaysToDateKey(start, 56),
  };
}

export function buildRepeatOccurrences({
  startsAt,
  endsAt,
  until,
  frequency,
}: {
  startsAt: string;
  endsAt: string | null;
  until: string;
  frequency: CalendarRepeatFrequency;
}):
  | { dates: { startsAt: string; endsAt: string | null }[]; error?: undefined }
  | {
      dates?: undefined;
      error: string;
    } {
  const first = Date.parse(startsAt);
  const end = endsAt ? Date.parse(endsAt) : null;
  const untilDay = dateKeyToDayNumber(until);
  if (
    !Number.isFinite(first) ||
    !Number.isFinite(untilDay) ||
    (end !== null && (!Number.isFinite(end) || end <= first))
  ) {
    return { error: "시작·종료 날짜를 확인해 주세요." };
  }
  const originalDate = kstDateKey(first);
  const firstDay = dateKeyToDayNumber(originalDate);
  const { min, max } = calendarRepeatEndDates(originalDate, frequency);
  if (untilDay < dateKeyToDayNumber(min)) {
    return { error: "반복 종료일은 두 번째 일정과 같은 날이나 그 이후로 선택해 주세요." };
  }
  if (untilDay > dateKeyToDayNumber(max)) {
    return {
      error: `반복은 시작일로부터 ${frequency === "yearly" ? 5 : 1}년 이내로 설정해 주세요.`,
    };
  }
  const duration = end === null ? 0 : end - first;
  const dates = [];
  let day = firstDay;
  for (let index = 1; day <= untilDay; index += 1) {
    const nextDay = dateKeyToDayNumber(occurrenceDate(originalDate, frequency, index));
    if (nextDay <= untilDay && duration > (nextDay - day) * DAY_MS) {
      return { error: "한 일정의 길이는 반복 간격 이내여야 해요." };
    }
    const offset = (day - firstDay) * DAY_MS;
    dates.push({
      startsAt: new Date(first + offset).toISOString(),
      endsAt: end === null ? null : new Date(end + offset).toISOString(),
    });
    day = nextDay;
  }
  return { dates };
}
