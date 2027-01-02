import { blockMinutes, type PixelGrid } from "@/lib/parsers/timetable-image-grid";
import type { TimetableOutputT, TimetableSlotT } from "@/lib/schemas";
import { minutesToClock, type ResolvedTimeAxis } from "@/lib/timetable-axis";
import { parseClockMinutes } from "@/lib/timetable-validation";

export type Weekday = TimetableSlotT["weekday"];

const DAY_BY_LABEL: Record<string, Weekday> = {
  월: "MON",
  화: "TUE",
  수: "WED",
  목: "THU",
  금: "FRI",
  토: "SAT",
  일: "SUN",
  mon: "MON",
  tue: "TUE",
  wed: "WED",
  thu: "THU",
  fri: "FRI",
  sat: "SAT",
  sun: "SUN",
};

export function weekdaysFromHeaders(headers: readonly string[] | null | undefined): Weekday[] {
  const out: Weekday[] = [];
  for (const header of headers ?? []) {
    const text = header.trim();
    const day = DAY_BY_LABEL[text.slice(0, 1)] ?? DAY_BY_LABEL[text.slice(0, 3).toLowerCase()];
    if (!day || out.includes(day)) return [];
    out.push(day);
  }
  return out;
}

export interface SnapReport {
  matched: number;
  changed: number;
  /** Coloured cells in the image that no course was read for. */
  unreadBlocks: { weekday: Weekday; startTime: string; endTime: string }[];
  /** Courses whose slot could not be tied to a cell in the image. */
  unmatchedCourses: string[];
}

interface SlotRef {
  courseIndex: number;
  slotIndex: number;
  start: number | null;
  end: number | null;
}

/**
 * Replace each slot's time with the time measured from its coloured cell.
 * Slots are tied to cells day by day: by order when both sides count the same
 * number of meetings that day, otherwise by the closest start time.
 */
export function snapSlotsToPixelGrid(
  output: TimetableOutputT,
  grid: PixelGrid,
  axis: ResolvedTimeAxis,
  weekdays: readonly Weekday[],
): SnapReport | null {
  if (axis.kind !== "clock" || axis.rowHours.length === 0) return null;
  // The labelled rows must line up with the measured hour lines.
  const measuredRows = grid.rowLines.length - 1;
  if (Math.abs(measuredRows - axis.rowHours.length) > 1) return null;
  const base = axis.rowHours[0] * 60;
  const report: SnapReport = { matched: 0, changed: 0, unreadBlocks: [], unmatchedCourses: [] };

  type Cell = { start: number; end: number };
  type Day = { weekday: Weekday; cells: Cell[]; slots: SlotRef[]; pairs: [SlotRef, number][] };
  const days: Day[] = weekdays.map((weekday, column) => {
    const cells = grid.blocks
      .filter((block) => block.column === column)
      .map((block) => {
        const m = blockMinutes(grid, block);
        return { start: base + m.start, end: base + m.end };
      })
      .filter((cell) => cell.end - cell.start >= 15)
      .sort((a, b) => a.start - b.start);
    const slots: SlotRef[] = [];
    output.courses.forEach((course, courseIndex) => {
      course.slots.forEach((slot, slotIndex) => {
        if (slot.weekday !== weekday) return;
        slots.push({
          courseIndex,
          slotIndex,
          start: parseClockMinutes(slot.startTime),
          end: parseClockMinutes(slot.endTime),
        });
      });
    });
    slots.sort((a, b) => (a.start ?? 9999) - (b.start ?? 9999));
    const pairs: [SlotRef, number][] = [];
    // Order pairing only when every slot's start is known: an unread start is
    // sorted last and would shift every class after it onto the wrong cell.
    if (slots.length === cells.length && slots.every((slot) => slot.start != null)) {
      slots.forEach((slot, i) => {
        pairs.push([slot, i]);
      });
    } else {
      const used = new Set<number>();
      const taken = new Set<SlotRef>();
      const options: { slot: SlotRef; cell: number; distance: number }[] = [];
      for (const slot of slots) {
        if (slot.start == null) continue;
        cells.forEach((cell, i) => {
          options.push({ slot, cell: i, distance: Math.abs(cell.start - (slot.start as number)) });
        });
      }
      options.sort((a, b) => a.distance - b.distance);
      for (const option of options) {
        if (option.distance > 90 || used.has(option.cell) || taken.has(option.slot)) continue;
        pairs.push([option.slot, option.cell]);
        used.add(option.cell);
        taken.add(option.slot);
      }
    }
    return { weekday, cells, slots, pairs };
  });

  // The model read the hour labels next to each class. If the measured cells
  // disagree with it by about an hour across the board, the pixel grid is
  // anchored on the wrong line (a tinted header band, a header as tall as a
  // row): do not guess which side is right, ask the student instead.
  const diffs = days.flatMap((day) =>
    day.pairs
      .filter(([slot]) => slot.start != null)
      .map(([slot, cell]) => (slot.start as number) - day.cells[cell].start),
  );
  if (diffs.length >= 1) {
    const sorted = [...diffs].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    if (Math.abs(median) >= 45) return null;
  }

  for (const day of days) {
    const usedCells = new Set<number>();
    const usedSlots = new Set<SlotRef>();
    const paired = new Set(day.pairs.map(([ref]) => ref));
    for (const [ref, index] of day.pairs) {
      const cell = day.cells[index];
      // Paired by order but far from what the model read: leave it to the student.
      if (ref.start != null && Math.abs(ref.start - cell.start) > 90) continue;
      // One coloured run that spans the start of another class that day is two
      // same-coloured cells read as one: do not stretch this class over the other.
      const swallows = day.slots.some(
        (other) =>
          other !== ref &&
          !paired.has(other) &&
          other.start != null &&
          other.start > cell.start + 10 &&
          other.start < cell.end - 10,
      );
      if (swallows) continue;
      const course = output.courses[ref.courseIndex];
      const slot = course.slots[ref.slotIndex];
      const startTime = minutesToClock(cell.start);
      const endTime = minutesToClock(cell.end);
      if (slot.startTime !== startTime || slot.endTime !== endTime) report.changed += 1;
      course.slots[ref.slotIndex] = {
        ...slot,
        startTime,
        endTime,
        startPeriod: null,
        endPeriod: null,
      };
      report.matched += 1;
      usedCells.add(index);
      usedSlots.add(ref);
    }
    day.cells.forEach((cell, i) => {
      if (usedCells.has(i)) return;
      report.unreadBlocks.push({
        weekday: day.weekday,
        startTime: minutesToClock(cell.start),
        endTime: minutesToClock(cell.end),
      });
    });
    const flag = (ref: SlotRef) => {
      const course = output.courses[ref.courseIndex];
      course.confidence = Math.min(course.confidence, 0.5);
      if (!report.unmatchedCourses.includes(course.name)) report.unmatchedCourses.push(course.name);
    };
    for (const slot of day.slots) if (!usedSlots.has(slot)) flag(slot);
    // Two meetings of the same day must not overlap after measuring.
    const spans = day.slots.map((ref) => {
      const slot = output.courses[ref.courseIndex].slots[ref.slotIndex];
      return {
        ref,
        start: parseClockMinutes(slot.startTime),
        end: parseClockMinutes(slot.endTime),
      };
    });
    for (let i = 0; i < spans.length; i++) {
      for (let j = i + 1; j < spans.length; j++) {
        const a = spans[i];
        const b = spans[j];
        if (a.start == null || a.end == null || b.start == null || b.end == null) continue;
        if (a.start < b.end && b.start < a.end) {
          flag(a.ref);
          flag(b.ref);
        }
      }
    }
  }
  return report;
}
