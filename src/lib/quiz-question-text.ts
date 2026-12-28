import { formatShortAnswer } from "@/lib/answer-display";

const MAX_LENGTH = 1500;

/**
 * The question a student puts to the AI after an answer was checked. It is only built from a
 * graded question: the answer is already on screen, so the AI explains and never solves it.
 */
export function explainRequest(question: {
  kind: "multiple-choice" | "short-answer" | "essay";
  stem: string;
  choices?: Array<{ key: string; text: string }> | null;
  answer: string;
  submitted: string | null;
  correct: boolean;
}): string {
  const pick = (key: string | null) =>
    question.choices?.find((choice) => choice.key === key)?.text ?? key;
  const answer =
    question.kind === "short-answer" ? formatShortAnswer(question.answer) : pick(question.answer);
  return [
    question.correct
      ? "이 문제의 답이 왜 맞는지 자료를 근거로 쉽게 설명해 주세요."
      : "이 문제를 왜 틀렸는지 자료를 근거로 쉽게 설명해 주세요.",
    "",
    `문제: ${question.stem}`,
    `정답: ${answer}`,
    question.submitted && !question.correct ? `내 답: ${pick(question.submitted)}` : null,
  ]
    .filter((line) => line !== null)
    .join("\n")
    .slice(0, MAX_LENGTH);
}
