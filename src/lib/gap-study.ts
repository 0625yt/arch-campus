export interface GapCourseDue {
  courseId: string;
  courseName: string;
  dueCount: number;
  retention: number | null;
}

export interface GapStudyPlan {
  courseId: string;
  courseName: string;
  cards: number;
  minutes: number;
  reason: "next-class" | "most-due";
}

export const GAP_TRAVEL_BUFFER_MIN = 10;
export const SECONDS_PER_CARD = 90;
export const MIN_STUDY_MIN = 10;

export function recommendGapStudy(input: {
  minutesFree: number;
  nextCourseId: string | null;
  courses: GapCourseDue[];
}): GapStudyPlan | null {
  const { minutesFree, nextCourseId, courses } = input;
  if (!Number.isFinite(minutesFree)) return null;

  const usable = minutesFree - GAP_TRAVEL_BUFFER_MIN;
  if (usable < MIN_STUDY_MIN) return null;

  const capacity = Math.floor((usable * 60) / SECONDS_PER_CARD);
  const candidates = courses.filter((course) => course.dueCount > 0);
  const nextCourse = candidates.find((course) => course.courseId === nextCourseId);
  const course =
    nextCourse ??
    candidates.sort(
      (a, b) =>
        b.dueCount - a.dueCount ||
        (a.retention ?? 0) - (b.retention ?? 0) ||
        a.courseName.localeCompare(b.courseName, "ko"),
    )[0];
  if (!course) return null;

  const cards = Math.max(1, Math.min(course.dueCount, capacity));
  return {
    courseId: course.courseId,
    courseName: course.courseName,
    cards,
    minutes: Math.max(1, Math.ceil((cards * SECONDS_PER_CARD) / 60)),
    reason: nextCourse ? "next-class" : "most-due",
  };
}
