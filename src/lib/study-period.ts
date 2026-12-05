export const studyPeriods = ["midterm", "final"] as const;
export type StudyPeriod = (typeof studyPeriods)[number];
export type StudyPeriodView = StudyPeriod | "all" | "unassigned";

export const studyPeriodLabels: Record<StudyPeriodView, string> = {
  all: "전체",
  midterm: "중간고사",
  final: "기말고사",
  unassigned: "미분류",
};

export function parseStudyPeriod(value: unknown): StudyPeriodView {
  return value === "midterm" || value === "final" || value === "unassigned" ? value : "all";
}

export function matchesStudyPeriod(period: StudyPeriodView, value: StudyPeriod | null) {
  return period === "all" || (period === "unassigned" ? value === null : value === period);
}
