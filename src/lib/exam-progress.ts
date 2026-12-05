import { latestQuestionResults, parseAttemptResults } from "./attempt-results";
import type { ExamItemT } from "./course-exam";
import type { QuizQuestionT } from "./schemas";

export function summarizeExamSkills(
  items: ExamItemT[],
  quizzes: Array<{ id: string; questions: QuizQuestionT[] }>,
  attempts: Array<{ id: string; quiz_id: string; created_at: string; results: unknown }>,
  examId: string | null,
) {
  const normalize = (s: string) => s.normalize("NFKC").replace(/\s+/gu, "").toLowerCase();
  const rows = items.map((i) => ({
    number: i.number,
    label: i.label,
    answered: 0,
    wrong: 0,
    missingCriteria: [] as Array<{ label: string; count: number }>,
  }));
  const byQuiz = new Map(quizzes.map((q) => [q.id, q]));
  const latest = latestQuestionResults(
    attempts.map((a) => ({
      attemptId: a.id,
      quizId: a.quiz_id,
      createdAt: a.created_at,
      results: parseAttemptResults(a.results),
    })),
  );
  for (const activity of latest) {
    const q = byQuiz
      .get(activity.quizId)
      ?.questions.find((q) => q.id === activity.result.questionId);
    if (
      !q?.exam ||
      (q.exam.examId ?? null) !== examId ||
      activity.result.submitted === null ||
      activity.result.rubricFeedback?.status === "unavailable"
    )
      continue;
    const row = rows.find(
      (r) => r.number === q.exam?.number && normalize(r.label) === normalize(q.exam.label),
    );
    if (!row) continue;
    row.answered++;
    if (!activity.result.correct) row.wrong++;
    for (const c of activity.result.rubricFeedback?.criteria ?? []) {
      if (c.earned >= c.maximum) continue;
      const missing = row.missingCriteria.find((m) => m.label === c.label);
      if (missing) missing.count++;
      else row.missingCriteria.push({ label: c.label, count: 1 });
    }
  }
  return rows.sort((a, b) => b.wrong - a.wrong || a.number - b.number);
}
