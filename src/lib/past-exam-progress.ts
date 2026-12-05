import { parseAttemptResults } from "./attempt-results";
import { pastExamAnswerKeys } from "./past-exam";
import type { ExamExtractedQuestionT } from "./schemas";

export function pastExamCategory(q: ExamExtractedQuestionT): string {
  if (q.kind === "essay") return "서술형";
  if (q.kind === "short-answer") {
    if (/^[OX○×](?:\s|$|\()/i.test(q.answer ?? "")) return "O/X";
    if (/매칭|연결|짝|짝지|기호/.test(q.stem)) return "연결·기호형";
    return "단답·빈칸형";
  }
  if (pastExamAnswerKeys(q.answer).length > 1) return "객관식 · 복수 정답";
  return /옳지|적절하지|잘못|아닌|틀린/.test(q.stem) ? "객관식 · 오류 찾기" : "객관식 · 개념 이해";
}
export interface PastQuestionProgress {
  questionId: number;
  category: string;
  attempts: number;
  wrong: number;
  latestCorrect: boolean;
  latestAt: string;
}
export function pastExamProgress(
  questions: ExamExtractedQuestionT[],
  attempts: Array<{ id: string; created_at: string; results: unknown }>,
) {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const progress = new Map<number, PastQuestionProgress>();
  const seen = new Set<string>();
  const latestIds = new Map<number, string>();
  for (const attempt of attempts)
    for (const r of parseAttemptResults(attempt.results)) {
      const q = byId.get(r.questionId),
        key = `${attempt.id}:${r.questionId}`;
      if (!q || seen.has(key) || !r.submitted?.trim()) continue;
      seen.add(key);
      const time = r.gradedAt ?? attempt.created_at;
      const current = progress.get(q.id) ?? {
        questionId: q.id,
        category: pastExamCategory(q),
        attempts: 0,
        wrong: 0,
        latestCorrect: r.correct,
        latestAt: time,
      };
      current.attempts++;
      if (!r.correct) current.wrong++;
      if (
        Date.parse(time) > Date.parse(current.latestAt) ||
        (Date.parse(time) === Date.parse(current.latestAt) &&
          attempt.id >= (latestIds.get(q.id) ?? ""))
      ) {
        current.latestAt = time;
        current.latestCorrect = r.correct;
        latestIds.set(q.id, attempt.id);
      }
      progress.set(q.id, current);
    }
  const items = [...progress.values()].sort(
    (a, b) => b.wrong - a.wrong || a.questionId - b.questionId,
  );
  const types = new Map<
    string,
    { category: string; attempts: number; wrong: number; unresolved: number }
  >();
  for (const item of items) {
    const t = types.get(item.category) ?? {
      category: item.category,
      attempts: 0,
      wrong: 0,
      unresolved: 0,
    };
    t.attempts += item.attempts;
    t.wrong += item.wrong;
    if (!item.latestCorrect) t.unresolved++;
    types.set(t.category, t);
  }
  return {
    items,
    types: [...types.values()].sort((a, b) => b.wrong - a.wrong),
    unresolved: items.filter((i) => !i.latestCorrect).map((i) => i.questionId),
    frequent: items.filter((i) => i.wrong >= 2).map((i) => i.questionId),
  };
}
export type PastExamProgress = ReturnType<typeof pastExamProgress>;

export function pastReviewQuestion(q: ExamExtractedQuestionT) {
  return {
    id: q.id,
    kind: q.kind,
    topic: pastExamCategory(q),
    difficulty: "보통" as const,
    stem: q.stem,
    passage: null,
    choices: q.choices ?? null,
    answer: q.answer ?? "",
    explanation: q.explanation ?? "",
    evidence: q.sourceQuote,
    evidencePage: q.sourcePageNum,
    exam: undefined,
  };
}
