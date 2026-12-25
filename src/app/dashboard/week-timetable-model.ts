import {
  buildTimetable,
  type CourseLike,
  type CourseSlot,
  layoutCourseSlots,
  type Weekday,
} from "@/lib/timetable-grid";

const WEEK: Weekday[] = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const SCHOOL_DAYS: Weekday[] = ["MON", "TUE", "WED", "THU", "FRI"];

export const WEEK_GRID = {
  /** Room for the hour numbers on the left. */
  gutter: 26,
  /** The open day is this many times as wide as a closed one. */
  open: 1.6,
  nameSize: 12,
  nameLine: 15,
  /** Space around the text of a block, top and bottom together. */
  blockInset: 16,
  minHour: 50,
  maxHour: 84,
  /** Grid width on the narrowest phone we support (360px). */
  narrowest: 320,
} as const;

export interface WeekColumn {
  weekday: Weekday;
  /** Days from today's date to this column. Past the last class day, the next week shows. */
  offset: number;
  blocks: Array<{ course: CourseSlot; lane: number; laneCount: number }>;
}

export interface WeekGrid {
  columns: WeekColumn[];
  /** The day to open first: today, or the next day with a class. */
  focus: Weekday;
  hourStart: number;
  hourEnd: number;
  /** Pixels per hour, tall enough for every course name to show in full. */
  hourHeight: number;
}

/** Advance widths in Pretendard at our letter spacing, rounded up. */
function textWidth(text: string, size: number): number {
  let em = 0;
  for (const ch of text) em += /[ -~]/.test(ch) ? 0.55 : 0.86;
  return em * size;
}

/** Lines a name takes when words wrap whole and only over-long words break. */
export function nameLines(name: string, width: number, size: number = WEEK_GRID.nameSize): number {
  let lines = 1;
  let used = 0;
  for (const word of name.trim().split(/\s+/)) {
    const gap = used ? textWidth(" ", size) : 0;
    if (used + gap + textWidth(word, size) <= width) {
      used += gap + textWidth(word, size);
      continue;
    }
    if (used) lines++;
    used = 0;
    for (const ch of word) {
      const next = textWidth(ch, size);
      if (used && used + next > width) {
        lines++;
        used = 0;
      }
      used += next;
    }
  }
  return lines;
}

export function buildWeekGrid(
  courses: Array<CourseLike & { category?: string }>,
  todayIndex: number,
): WeekGrid | null {
  const data = buildTimetable(courses.filter((c) => !c.category || c.category === "semester"));
  if (data.slots.length === 0) return null;

  const shown = WEEK.filter((d) => SCHOOL_DAYS.includes(d) || data.activeWeekdays.includes(d));
  const last = WEEK.indexOf(shown[shown.length - 1]);
  const week = last < todayIndex ? 7 : 0;
  const columns = shown.map((weekday) => ({
    weekday,
    offset: WEEK.indexOf(weekday) - todayIndex + week,
    blocks: layoutCourseSlots(data.slots.filter((s) => s.slot.weekday === weekday)),
  }));

  const columnWidth =
    (WEEK_GRID.narrowest - WEEK_GRID.gutter) / (columns.length - 1 + WEEK_GRID.open);
  let hourHeight: number = WEEK_GRID.minHour;
  for (const { blocks } of columns) {
    for (const { course, laneCount } of blocks) {
      const lines = nameLines(
        course.courseName,
        columnWidth / laneCount - (laneCount > 1 ? 10 : 11),
      );
      const hours = (course.slot.endMinute - course.slot.startMinute) / 60;
      hourHeight = Math.max(
        hourHeight,
        (lines * WEEK_GRID.nameLine + WEEK_GRID.blockInset) / hours,
      );
    }
  }
  const withClass = columns.filter((column) => column.blocks.length > 0);
  const focus = withClass.find((column) => column.offset >= 0) ?? withClass[0];
  return {
    columns,
    focus: focus.weekday,
    hourStart: data.hourStart,
    hourEnd: data.hourEnd,
    hourHeight: Math.min(WEEK_GRID.maxHour, Math.ceil(hourHeight)),
  };
}
