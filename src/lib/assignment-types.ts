export const REPORT_TYPES = [
  "분석",
  "비평",
  "주장",
  "비교",
  "사례 연구",
  "조사 보고",
  "실험 보고",
  "프로젝트 제안",
] as const;
export type ReportType = (typeof REPORT_TYPES)[number];
