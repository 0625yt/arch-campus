import type { RubricFeedbackT } from "./exam-feedback";

/** Exam-point totals for a result screen; zod-free so the quiz screens do not load the schemas. */
export function examPracticePoints(
  results: Array<{ correct: boolean; examPoints?: number; rubricFeedback?: RubricFeedbackT }>,
) {
  let earned = 0,
    maximum = 0,
    pending = 0;
  for (const r of results) {
    if (r.examPoints === undefined) continue;
    if (r.rubricFeedback?.status === "unavailable") {
      pending += r.examPoints;
      continue;
    }
    maximum += r.examPoints;
    earned += r.rubricFeedback?.earned ?? (r.correct ? r.examPoints : 0);
  }
  return { earned, maximum, pending };
}
