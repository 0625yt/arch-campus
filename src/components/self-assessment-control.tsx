"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { clientErrorMessage } from "@/lib/client-error";
import type { GradedResult } from "@/lib/services/grade-quiz";
/** Answers picked from options are right or wrong as they are: nothing to argue about meaning. */
export function isPickQuestion(kind: string, paperFormat?: string): boolean {
  return kind === "multiple-choice" || paperFormat === "select" || paperFormat === "ox";
}

export function SelfAssessmentControl({
  quizId,
  attemptId,
  questionId,
  correct,
  selfAssessed,
  isPick = false,
  onChange,
  refreshOnChange = true,
}: {
  quizId: string;
  attemptId: string;
  questionId: number;
  correct: boolean;
  selfAssessed?: boolean;
  /** Picked from options: only an earlier self-acceptance can still be undone. */
  isPick?: boolean;
  onChange?: (result: GradedResult) => void;
  /** Off in today's loop session: a refresh rebuilds the block and would drop the open answers. */
  refreshOnChange?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if ((correct || isPick) && !selfAssessed) return null;
  async function save() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/quiz/${quizId}/self-assess`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ attemptId, questionId, accepted: !selfAssessed }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "저장하지 못했어요");
      onChange?.(data.result);
      if (refreshOnChange) router.refresh();
    } catch (e) {
      setError(clientErrorMessage(e, "저장하지 못했어요"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-4 px-1 text-[14px]">
      <p className="text-[var(--color-apple-muted)]">
        {selfAssessed
          ? "직접 인정한 정답이에요. 학습 점수와 오답 목록에 반영했어요."
          : "의미가 맞는데 오답으로 표시됐나요? 원문과 해설을 확인하고 직접 정답으로 인정할 수 있어요."}
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={save}
        className="mt-2 min-h-11 text-[15px] font-semibold text-fg disabled:opacity-50"
      >
        {busy ? "저장 중…" : selfAssessed ? "자동 채점으로 되돌리기" : "내 답을 정답으로 인정"}
      </button>
      {error && (
        <p role="alert" className="text-[var(--color-urgent-strong)]">
          {error}
        </p>
      )}
    </div>
  );
}
