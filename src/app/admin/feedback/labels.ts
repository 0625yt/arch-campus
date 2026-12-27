import {
  type FeedbackStatus,
  QUIZ_ITEM_CATEGORIES,
  SUMMARY_CATEGORIES,
} from "@/lib/schemas/feedback-categories";

export const STATUS_LABELS: Record<FeedbackStatus, string> = {
  new: "새 피드백",
  triaged: "확인함",
  accepted: "반영",
  wontfix: "반영 안 함",
};

export function targetLabel(type: string): string {
  return type === "summary" ? "요약" : type === "quiz_item" ? "문제" : type;
}

export function categoryLabel(type: string, category: string): string {
  const list = type === "summary" ? SUMMARY_CATEGORIES : QUIZ_ITEM_CATEGORIES;
  return list.find((item) => item.value === category)?.label ?? category;
}
