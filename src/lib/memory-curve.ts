/**
 * FSRS-style forgetting curve helpers for the home "memory" card.
 * Pure functions only, so they can be unit-tested and shared with client code.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Retrievability R = (1 + t / (9 * S))^-1, t in days, S = stability in days. */
export function retrievability(elapsedDays: number, stability: number): number {
  if (!(stability > 0)) return 0;
  const t = Math.max(0, elapsedDays);
  return 1 / (1 + t / (9 * stability));
}

export interface MemoryCardInput {
  courseId: string;
  courseName: string;
  dueAt: string;
  stability: number;
  lastReviewAt: string | null;
  /** Due, but over today's limit: it comes on a later day. */
  held?: boolean;
}

export interface CourseMemory {
  courseId: string;
  courseName: string;
  cardCount: number;
  dueCount: number;
  /** Average retrievability of reviewed cards, 0-100. Null when no card was reviewed yet. */
  retention: number | null;
  /** Mean stability (days) of the reviewed cards, used to draw the decay curve. */
  stabilityDays: number | null;
}

export interface MemorySummary {
  courses: CourseMemory[];
  totalCards: number;
  totalDue: number;
  /** Every course with cards due now, not cut by `limit`, for the free-time suggestion. */
  dueCourses?: Array<Pick<CourseMemory, "courseId" | "courseName" | "dueCount" | "retention">>;
}

export function summarizeMemory(cards: MemoryCardInput[], now: Date, limit = 3): MemorySummary {
  const byCourse = new Map<
    string,
    {
      name: string;
      cards: number;
      due: number;
      rSum: number;
      sSum: number;
      reviewed: number;
    }
  >();
  let totalDue = 0;
  for (const card of cards) {
    const entry = byCourse.get(card.courseId) ?? {
      name: card.courseName,
      cards: 0,
      due: 0,
      rSum: 0,
      sSum: 0,
      reviewed: 0,
    };
    entry.cards += 1;
    if (!card.held && Date.parse(card.dueAt) <= now.getTime()) {
      entry.due += 1;
      totalDue += 1;
    }
    if (card.stability > 0 && card.lastReviewAt) {
      const elapsed = (now.getTime() - Date.parse(card.lastReviewAt)) / DAY_MS;
      if (Number.isFinite(elapsed)) {
        entry.rSum += retrievability(elapsed, card.stability);
        entry.sSum += card.stability;
        entry.reviewed += 1;
      }
    }
    byCourse.set(card.courseId, entry);
  }
  const all = [...byCourse.entries()].map(([courseId, e]) => ({
    courseId,
    courseName: e.name,
    cardCount: e.cards,
    dueCount: e.due,
    retention: e.reviewed ? Math.round((e.rSum / e.reviewed) * 100) : null,
    stabilityDays: e.reviewed ? e.sSum / e.reviewed : null,
  }));
  const courses = [...all]
    .sort((a, b) => b.cardCount - a.cardCount || a.courseName.localeCompare(b.courseName, "ko"))
    .slice(0, limit);
  const dueCourses = all
    .filter((c) => c.dueCount > 0)
    .map(({ courseId, courseName, dueCount, retention }) => ({
      courseId,
      courseName,
      dueCount,
      retention,
    }));
  return { courses, totalCards: cards.length, totalDue, dueCourses };
}

/**
 * SVG path of a decay curve that starts at 100% and ends at `percent` after `days` days.
 * Coordinates fit a `width` x `height` box with a small padding.
 */
export function decayCurvePath(percent: number, width = 84, height = 34, days = 7): string {
  const p = Math.min(0.999, Math.max(0.01, percent / 100));
  const tau = -days / Math.log(p);
  const steps = 40;
  let d = "";
  for (let i = 0; i <= steps; i++) {
    const x = (i / steps) * days;
    const v = Math.exp(-x / tau);
    d += `${i ? "L" : "M"}${((i / steps) * width).toFixed(1)} ${(height - 3 - v * (height - 8)).toFixed(1)}`;
  }
  return d;
}
