/** Operator names for the tool keys stored in jobs, incidents and usage. */
const TOOL_LABELS: Record<string, string> = {
  summarize: "요약",
  quiz: "문제 생성",
  presentation: "발표",
  "book-review": "독후감",
  "wizard-cram": "벼락치기",
  "wizard-assignment": "과제 요구사항",
  "wizard-exam": "시험 흐름",
  "report-checklist": "교수 요구사항",
  "report-structure": "리포트 구조",
  "material-upload": "파일 업로드",
  "syllabus-extract": "강의계획서 가져오기",
  "timetable-extract": "시간표 가져오기",
  "exam-extract": "기출 읽기",
  "convert-pdf": "PDF 변환",
  "post-mortem": "시험 뒤 돌아보기",
  chat: "자료 챗",
  "chat-free": "코치 챗",
};

export function toolLabel(tool: string): string {
  return TOOL_LABELS[tool] ?? tool;
}
