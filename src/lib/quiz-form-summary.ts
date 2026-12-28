import {
  KIND_LABELS,
  QUIZ_KINDS,
  type QuizCompositionT,
  type QuizKind,
  resolveQuizComposition,
} from "@/lib/quiz-composition";

const PAPER_MODE_LABELS = { mix: "섞어서", weak: "자주 틀린 개념", new: "새 유형" };

/** One line describing the choices hidden behind the quiz form's collapsed row. */
export function summarizeQuizForm(input: {
  style: "classic" | "paper";
  paperMode: keyof typeof PAPER_MODE_LABELS;
  difficulty: string;
  kinds: ReadonlySet<QuizKind>;
  composition: QuizCompositionT | null;
  compositionPending: boolean;
  scope: string;
  extraCount: number;
  intentNote: string;
}): string {
  const parts: string[] = [];
  if (input.style === "paper") {
    parts.push("시험지 형식", PAPER_MODE_LABELS[input.paperMode], input.difficulty);
  } else {
    parts.push("일반 문제", input.difficulty);
    const exact = input.composition ? resolveQuizComposition(input.composition) : null;
    if (input.compositionPending || (exact && !exact.ok)) {
      parts.push("유형 구성 확인 필요");
    } else if (exact?.ok) {
      // The count field is hidden for an exact split, so the total is told here.
      parts.push(
        `총 ${exact.total}문제`,
        exact.kinds.map((kind) => `${KIND_LABELS[kind]} ${exact.counts[kind]}`).join("·"),
      );
    } else {
      parts.push(
        QUIZ_KINDS.filter((kind) => input.kinds.has(kind))
          .map((kind) => KIND_LABELS[kind])
          .join("·"),
      );
    }
  }
  const scope = input.scope.trim();
  if (scope) parts.push(`범위: ${scope}`);
  // The open material counts as one of the bundle.
  if (input.extraCount > 0) parts.push(`자료 ${input.extraCount + 1}개 묶음`);
  if (input.intentNote.trim()) parts.push("추가 요청 있음");
  return parts.join(", ");
}
