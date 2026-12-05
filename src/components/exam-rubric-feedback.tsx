import type { RubricFeedbackT } from "@/lib/exam-feedback";

export function ExamRubricFeedback({ feedback }: { feedback?: RubricFeedbackT }) {
  if (!feedback) return null;
  return (
    <section
      aria-label="평가 기준별 연습 피드백"
      className="my-4 rounded-xl border border-[var(--color-line-strong)] p-4 text-sm leading-relaxed"
    >
      <h3 className="font-semibold">평가 기준별 연습 피드백</h3>
      <p>
        {feedback.origin === "teacher" ? "교수님 제공으로 입력한 기준" : "직접 작성한 연습 기준"} ·{" "}
        {feedback.status === "reviewed"
          ? `${feedback.earned}/${feedback.maximum}점`
          : "세부 배점 검토 보류"}
      </p>
      <ul className="mt-3 space-y-3">
        {feedback.criteria.map((c) => (
          <li key={c.id}>
            <strong>
              {c.label} · {c.earned}/{c.maximum}점
            </strong>
            <p>{c.reason}</p>
            {c.quote && (
              <blockquote className="text-[var(--color-fg-muted)]">
                내 답의 근거: “{c.quote}”
              </blockquote>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-[var(--color-fg-muted)]">{feedback.note}</p>
    </section>
  );
}
