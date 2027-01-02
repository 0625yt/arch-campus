import { type AcademicCourse, type CourseGrade, calculateGpa } from "@/lib/academic";
import type { TargetGrade } from "./grade-save-queue";

export interface ProjectionCourse extends AcademicCourse {
  targetGrade?: TargetGrade | null;
}

export interface SemesterProjection {
  /** Final grades where given, the course target elsewhere. Null when nothing can be counted. */
  gpa: number | null;
  /** Courses still without a final grade (P/NP and 0-credit courses count too). */
  open: number;
  /** Open courses whose target is set, so they are part of `gpa`. */
  targeted: number;
}

/** A target letter as the grade it would be ("A" means A0). */
export function targetToGrade(target: TargetGrade | null | undefined): CourseGrade | null {
  if (target === "A") return "A0";
  if (target === "B") return "B0";
  return target ?? null;
}

/**
 * What the semester GPA becomes if every open course ends at its target.
 * Only shown while some course is open and at least one open course has a target: otherwise it
 * would just repeat the semester GPA under another name.
 */
export function projectSemester(courses: readonly ProjectionCourse[]): SemesterProjection {
  const open = courses.filter((course) => !course.grade);
  const targeted = open.filter((course) => targetToGrade(course.targetGrade)).length;
  const { gpa } = calculateGpa(
    courses.map((course) => ({
      ...course,
      grade: course.grade ?? targetToGrade(course.targetGrade),
    })),
  );
  return { gpa: targeted > 0 ? gpa : null, open: open.length, targeted };
}
