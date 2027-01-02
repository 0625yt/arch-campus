import type { TimetableOutputT } from "@/lib/schemas";

/**
 * Decides whether a timetable's left axis counts clock hours (Everytime:
 * 9 10 11 12 1 2 …) or class periods (1교시, 2교시 …), from the labels the
 * model transcribed. The model only copies text here; the decision and the
 * 12-hour to 24-hour conversion are done in code so a wrong guess by the model
 * cannot turn "9" o'clock into "9th period".
 */
export type TimeAxisKind = "clock" | "period" | "none";

export interface ResolvedTimeAxis {
  kind: TimeAxisKind;
  /** 24-hour start hour of each labelled row, top to bottom (clock only). */
  rowHours: number[];
  /** The label numbers as read, top to bottom, aligned with rowHours. */
  labelNumbers: number[];
}

/** The hour a label names: "09:00" and "1 09:00" give 9, "오후 2시" and "2" give 2. */
function labelNumber(label: string): number | null {
  const clock = /(\d{1,2}):(\d{2})/.exec(label);
  if (clock) return Number(clock[1]);
  const match = /(\d{1,2})/.exec(label);
  return match ? Number(match[1]) : null;
}

export function resolveTimeAxis(
  labels: readonly string[] | null | undefined,
  modelKind?: TimeAxisKind | null,
): ResolvedTimeAxis {
  const clean = (labels ?? []).map((label) => label.trim()).filter(Boolean);
  const numbers = clean.map(labelNumber);
  const none: ResolvedTimeAxis = { kind: modelKind ?? "none", rowHours: [], labelNumbers: [] };
  if (clean.length === 0 || numbers.some((n) => n == null)) {
    return modelKind === "clock" || modelKind === "period" ? none : { ...none, kind: "none" };
  }
  const nums = numbers as number[];
  const text = clean.join(" ");
  const hasPeriodWord = /교시|period/i.test(text);
  const hasClockMark = /:\d{2}|\d\s*시|오전|오후|AM|PM/i.test(text) && !hasPeriodWord;
  // Rows that start at :30 or :10 cannot be mapped to whole hours.
  const offHour = clean.some((label) => /\d:(?!00)\d{2}/.test(label));
  let wraps = false;
  let increasing = true;
  for (let i = 1; i < nums.length; i++) {
    if (nums[i] === nums[i - 1] + 1) continue;
    if (nums[i - 1] === 12 && nums[i] === 1) {
      wraps = true;
      continue;
    }
    increasing = false;
  }

  let kind: TimeAxisKind;
  if (hasPeriodWord) kind = "period";
  else if (hasClockMark || wraps) kind = "clock";
  // Bare numbers without a 12→1 turn: a portal cropped to periods 7–11 looks
  // like a clock grid from 7. Only the model saw the picture, so it decides.
  else if (modelKind === "clock" || modelKind === "period") kind = modelKind;
  else if (nums[0] >= 7 && nums[0] <= 12) kind = "clock";
  else kind = "period";

  if (kind !== "clock") return { kind, rowHours: [], labelNumbers: nums };
  if (!increasing || offHour) return { kind, rowHours: [], labelNumbers: nums };

  // First label: nobody has class before 07:00, so a bare 1–6 is afternoon.
  // A written 24-hour clock ("13:00") is taken as it is.
  const pm = /오후|PM/i.test(clean[0]);
  const am = /오전|AM/i.test(clean[0]);
  const written24 = /\d{1,2}:\d{2}/.test(clean[0]) && !pm && !am && nums[0] >= 13;
  let hour = nums[0];
  if (!written24 && nums[0] < 12 && (pm || (!am && nums[0] <= 6))) hour += 12;
  const rowHours = [hour];
  for (let i = 1; i < nums.length; i++) {
    hour += 1;
    rowHours.push(hour);
  }
  if (rowHours[rowHours.length - 1] > 24) return { kind, rowHours: [], labelNumbers: nums };
  return { kind, rowHours, labelNumbers: nums };
}

function hhmm(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function hourOfLabel(axis: ResolvedTimeAxis, label: number): number | null {
  const index = axis.labelNumbers.indexOf(label);
  if (index < 0) return null;
  return axis.rowHours[index] ?? null;
}

/**
 * On a clock axis, a "period" the model returned is really an hour label.
 * Turn it back into clock time (label row start to the end of the last row)
 * and clear the period so no school period table is applied afterwards.
 */
export function applyClockAxis(output: TimetableOutputT, axis: ResolvedTimeAxis): number {
  if (axis.kind !== "clock" || axis.rowHours.length === 0) return 0;
  let converted = 0;
  for (const course of output.courses) {
    course.slots = course.slots.map((slot) => {
      if (slot.startPeriod == null) return slot;
      const startHour = hourOfLabel(axis, slot.startPeriod);
      const endHour = hourOfLabel(axis, slot.endPeriod ?? slot.startPeriod);
      const next = { ...slot, startPeriod: null, endPeriod: null };
      if (startHour == null || endHour == null || endHour < startHour) return next;
      converted += 1;
      if (slot.startTime && slot.endTime) return next;
      return { ...next, startTime: hhmm(startHour * 60), endTime: hhmm((endHour + 1) * 60) };
    });
  }
  return converted;
}

export { hhmm as minutesToClock };
