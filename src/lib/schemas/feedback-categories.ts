// Feedback choices with no schema library, so the feedback modal on quiz screens skips zod.

export const TARGET_TYPES = ["summary", "quiz_item"] as const;
export type FeedbackTargetType = (typeof TARGET_TYPES)[number];

export const SUMMARY_CATEGORIES = [
  { value: "accuracy", label: "정확도" },
  { value: "omission", label: "내용 누락" },
  { value: "format", label: "형식" },
  { value: "tone", label: "말투" },
  { value: "other", label: "기타" },
] as const;

export const QUIZ_ITEM_CATEGORIES = [
  { value: "answer_wrong", label: "정답 오류" },
  { value: "explanation_wrong", label: "해설 오류" },
  { value: "distractor_wrong", label: "보기 설명 오류" },
  { value: "unclear", label: "문제 모호함" },
  { value: "other", label: "기타" },
] as const;

const SUMMARY_VALUES = SUMMARY_CATEGORIES.map((c) => c.value) as readonly string[];
const QUIZ_VALUES = QUIZ_ITEM_CATEGORIES.map((c) => c.value) as readonly string[];

export function isValidCategoryFor(type: FeedbackTargetType, category: string): boolean {
  if (type === "summary") return SUMMARY_VALUES.includes(category);
  return QUIZ_VALUES.includes(category);
}

export const FEEDBACK_STATUSES = ["new", "triaged", "accepted", "wontfix"] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];
