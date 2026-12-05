"use client";
import { useEffect, useState } from "react";
import type { summarizeExamSkills } from "@/lib/exam-progress";
export function ExamWeaknesses({
  courseId,
  examId,
  available,
  disabled,
  onSelect,
}: {
  courseId: string;
  examId: string | null;
  available: number[];
  disabled: boolean;
  onSelect: (numbers: number[]) => void;
}) {
  const [skills, setSkills] = useState<ReturnType<typeof summarizeExamSkills>>([]);
  const [error, setError] = useState("");
  const [scope, setScope] = useState("");
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/courses/${courseId}/exam-progress${examId ? `?examId=${examId}` : ""}`, {
      cache: "no-store",
    })
      .then(async (r) => {
        const b = await r.json();
        if (!r.ok || !b.ok) throw new Error(b.error ?? "기록을 불러오지 못했어요.");
        if (!cancelled) {
          setSkills(b.skills);
          setScope(b.scope);
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [courseId, examId]);
  const weak = skills.filter((s) => s.wrong > 0 && available.includes(s.number));
  return (
    <details>
      <summary>교수님 평가 항목별 연습 기록</summary>
      {error && <p role="alert">{error}</p>}
      <ul>
        {skills.map((s) => (
          <li key={s.number}>
            {s.number}번 {s.label} · 채점 {s.answered}개 중 오답 {s.wrong}개
            {s.missingCriteria.length > 0
              ? ` · 보완할 기준: ${s.missingCriteria.map((c) => `${c.label} ${c.count}회`).join(", ")}`
              : ""}
          </li>
        ))}
      </ul>
      {!skills.some((s) => s.answered > 0) && <p>아직 이 시험 조건으로 채점한 기록이 없어요.</p>}
      <p className="text-xs">{scope}</p>
      <button
        type="button"
        disabled={disabled || !weak.length}
        onClick={() => onSelect(weak.map((s) => s.number))}
      >
        약한 평가 항목을 골라 새 문제로 연습
      </button>
    </details>
  );
}
