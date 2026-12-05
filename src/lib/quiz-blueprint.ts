import type { KindCounts } from "@/lib/quiz-composition";
import { normalizeQuizPassage, readQuizCodeBlock, readQuizPassageTable } from "@/lib/quiz-passage";
import type { QuizQuestionT } from "@/lib/schemas";

/** Kind quotas cost no extra model call. Rotate remainders across parallel batches. */
export function quizKindQuotas(
  count: number,
  kinds: readonly QuizQuestionT["kind"][] = ["multiple-choice"],
  batchIndex = 0,
): Partial<Record<QuizQuestionT["kind"], number>> {
  const selected = [...new Set(kinds.length ? kinds : ["multiple-choice" as const])];
  const quotas: Partial<Record<QuizQuestionT["kind"], number>> = {};
  for (const kind of selected) quotas[kind] = Math.floor(count / selected.length);
  for (let i = 0; i < count % selected.length; i++) {
    const kind = selected[(batchIndex + i) % selected.length];
    quotas[kind] = (quotas[kind] ?? 0) + 1;
  }
  return quotas;
}

function presentation(question: QuizQuestionT) {
  if (question.visual) return "graph";
  if (!question.passage) return "plain";
  const passage = normalizeQuizPassage(question.passage);
  if (readQuizCodeBlock(passage) !== null) return "code";
  if (readQuizPassageTable(passage)) return "table";
  return passage.startsWith("[그림 설명]") ? "figure" : "passage";
}

/** Keep answer-kind quotas and favor different verified formats and excerpts. */
export function selectQuizQuestions(
  candidates: readonly QuizQuestionT[],
  count: number,
  kinds?: readonly QuizQuestionT["kind"][],
  exact?: KindCounts,
): QuizQuestionT[] {
  const quotas = exact ? { ...exact } : quizKindQuotas(count, kinds);
  const selected = new Set<QuizQuestionT>();
  const usedPassages = new Set<string>();
  const canTake = (question: QuizQuestionT) =>
    selected.size < count &&
    !selected.has(question) &&
    (quotas[question.kind ?? "multiple-choice"] ?? 0) > 0;
  const newPassage = (question: QuizQuestionT) =>
    !question.passage || !usedPassages.has(normalizeQuizPassage(question.passage));
  const take = (question: QuizQuestionT) => {
    const kind = question.kind ?? "multiple-choice";
    selected.add(question);
    quotas[kind] = (quotas[kind] ?? 0) - 1;
    if (question.passage) usedPassages.add(normalizeQuizPassage(question.passage));
  };

  if (count > 1) {
    const candidatesWithFormats = candidates.map((question) => ({
      question,
      format: presentation(question),
    }));
    for (const format of ["graph", "table", "passage", "code", "figure", "plain"]) {
      const candidate = candidatesWithFormats.find(
        (item) => item.format === format && canTake(item.question) && newPassage(item.question),
      );
      if (candidate) take(candidate.question);
    }
    for (const question of candidates) {
      if (canTake(question) && newPassage(question)) take(question);
    }
  }
  for (const question of candidates) if (canTake(question)) take(question);
  for (const question of exact ? [] : candidates) {
    if (selected.size >= count) break;
    selected.add(question);
  }
  return candidates.filter((question) => selected.has(question)).slice(0, count);
}

export function missingQuizKinds(
  candidates: readonly QuizQuestionT[],
  count: number,
  kinds: readonly QuizQuestionT["kind"][] | undefined,
  exact?: KindCounts,
): QuizQuestionT["kind"][] {
  const quotas = exact ?? quizKindQuotas(count, kinds);
  return (Object.keys(quotas) as QuizQuestionT["kind"][]).filter(
    (kind) =>
      candidates.filter((question) => (question.kind ?? "multiple-choice") === kind).length <
      (quotas[kind] ?? 0),
  );
}
