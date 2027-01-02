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

function labelNumber(label: string): number | null {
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
  const hasClockMark = /:\d{2}|시\b|오전|오후|AM|PM/i.test(text) && !hasPeriodWord;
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
  else if (nums[0] >= 7 && nums[0] <= 12) kind = "clock";
  else if (nums[0] <= 3) kind = "period";
  else kind = modelKind === "clock" ? "clock" : "period";

  if (kind !== "clock") return { kind, rowHours: [], labelNumbers: nums };
  if (!increasing) return { kind, rowHours: [], labelNumbers: nums };

  // First label: nobody has class before 07:00, so 1–6 is afternoon.
  let hour = nums[0] <= 6 ? nums[0] + 12 : nums[0];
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
  if (axis.kind !== "clock") return 0;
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
