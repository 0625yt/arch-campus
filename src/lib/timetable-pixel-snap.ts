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

  weekdays.forEach((weekday, column) => {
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

    const pairs: [SlotRef, (typeof cells)[number]][] = [];
    const usedCells = new Set<number>();
    const usedSlots = new Set<SlotRef>();
    if (slots.length === cells.length) {
      slots.forEach((slot, i) => {
        pairs.push([slot, cells[i]]);
        usedCells.add(i);
        usedSlots.add(slot);
      });
    } else {
      const options: { slot: SlotRef; cell: number; distance: number }[] = [];
      for (const slot of slots) {
        if (slot.start == null) continue;
        cells.forEach((cell, i) => {
          options.push({ slot, cell: i, distance: Math.abs(cell.start - (slot.start as number)) });
        });
      }
      options.sort((a, b) => a.distance - b.distance);
      for (const option of options) {
        if (option.distance > 90 || usedCells.has(option.cell) || usedSlots.has(option.slot))
          continue;
        pairs.push([option.slot, cells[option.cell]]);
        usedCells.add(option.cell);
        usedSlots.add(option.slot);
      }
    }

    for (const [ref, cell] of pairs) {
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
    }
    cells.forEach((cell, i) => {
      if (usedCells.has(i)) return;
      report.unreadBlocks.push({
        weekday,
        startTime: minutesToClock(cell.start),
        endTime: minutesToClock(cell.end),
      });
    });
    for (const slot of slots) {
      if (usedSlots.has(slot)) continue;
      const course = output.courses[slot.courseIndex];
      course.confidence = Math.min(course.confidence, 0.5);
      if (!report.unmatchedCourses.includes(course.name)) report.unmatchedCourses.push(course.name);
    }
  });
  return report;
}
