"use client";

import { useState } from "react";
import plain from "@/components/plain.module.css";
import form from "@/components/tool-form.module.css";
import { clientErrorMessage } from "@/lib/client-error";
import type { AttemptReflection, AttemptReflectionCause } from "@/lib/data/attempt-reflections";

const CAUSE_OPTIONS: Array<{ value: AttemptReflectionCause; label: string }> = [
  { value: "concept-gap", label: "개념이 비었음" },
  { value: "confused", label: "비슷한 개념 혼동" },
  { value: "careless", label: "실수나 조건 누락" },
  { value: "time-pressure", label: "시간 부족" },
  { value: "guessed", label: "찍거나 감으로 품" },
  { value: "memory", label: "기억이 안 남" },
];

export function AttemptReflectionCard({
  attemptId,
  initial,
  ratio,
  weakTopics,
}: {
  attemptId: string;
  initial: AttemptReflection | null;
  ratio: number;
  weakTopics: string[];
}) {
  const [readiness, setReadiness] = useState(initial?.readiness ?? 3);
  const [satisfaction, setSatisfaction] = useState(initial?.satisfaction ?? 3);
  const [causes, setCauses] = useState<AttemptReflectionCause[]>(initial?.causes ?? []);
  const [nextAction, setNextAction] = useState(initial?.nextAction ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">(
    initial ? "saved" : "idle",
  );
  const [error, setError] = useState("");

  function toggleCause(cause: AttemptReflectionCause) {
    setStatus("idle");
    setCauses((current) =>
      current.includes(cause) ? current.filter((item) => item !== cause) : [...current, cause],
    );
  }

  async function save() {
    setStatus("saving");
    setError("");
    try {
      const response = await fetch(`/api/attempts/${attemptId}/reflection`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ readiness, satisfaction, causes, nextAction, notes }),
      });
      const payload = (await response.json()) as { ok: boolean; error?: string };
      if (!response.ok || !payload.ok) throw new Error(payload.error ?? "저장하지 못했어요.");
      setStatus("saved");
    } catch (cause) {
      setStatus("error");
      setError(clientErrorMessage(cause, "잠시 후 다시 시도해주세요."));
    }
  }

  return (
    <section id="reflection" className="mb-10 scroll-mt-24 fade-up">
      <h2 className={plain.title}>60초 회고</h2>
      <p className={plain.lead}>
        정답률 {ratio}%{weakTopics[0] && `, 약한 주제는 ${weakTopics[0]}`}. 틀린 이유를 남기면 다음
        복습이 쉬워져요.
      </p>
      <div className="mt-7 grid gap-8 lg:grid-cols-2">
        <RatingField
          legend="풀기 전 준비됐다고 느꼈나요?"
          value={readiness}
          onChange={(value) => {
            setReadiness(value);
            setStatus("idle");
          }}
          low="전혀"
          high="충분히"
        />
        <RatingField
          legend="결과가 얼마나 만족스러운가요?"
          value={satisfaction}
          onChange={(value) => {
            setSatisfaction(value);
            setStatus("idle");
          }}
          low="아쉬움"
          high="만족"
        />

        <fieldset className="lg:col-span-2">
          <legend className="text-[16px] wght-620 text-fg">막힌 이유</legend>
          <div className={`${plain.chips} mt-3`}>
            {CAUSE_OPTIONS.map((option) => {
              const selected = causes.includes(option.value);
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleCause(option.value)}
                  className={plain.chip}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </fieldset>

        <label className="lg:col-span-2">
          <span className="text-[16px] wght-620 text-fg">다음에 바꿀 한 가지</span>
          <input
            value={nextAction}
            maxLength={500}
            onChange={(event) => {
              setNextAction(event.target.value);
              setStatus("idle");
            }}
            placeholder="예: 금요일 저녁에 2단원 오답 10개를 다시 푼다"
            className={`${form.field} mt-3 w-full`}
          />
        </label>

        <label className="lg:col-span-2">
          <span className="text-[16px] wght-620 text-fg">짧은 메모</span>
          <textarea
            value={notes}
            maxLength={2000}
            rows={3}
            onChange={(event) => {
              setNotes(event.target.value);
              setStatus("idle");
            }}
            placeholder="헷갈린 개념, 시험 중 느낀 점을 자유롭게 적어두세요."
            className={`${form.field} mt-3 w-full`}
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3 lg:col-span-2">
          <p aria-live="polite" className="text-[15px] text-[var(--color-apple-muted)]">
            {status === "saved" && "저장됐어요. 다음 복습 전에 다시 볼 수 있어요."}
            {status === "error" && (
              <span className="text-[var(--color-urgent-strong)]">{error}</span>
            )}
            {status === "idle" && initial && "수정한 내용은 저장 버튼을 눌러 반영해주세요."}
          </p>
          <button
            type="button"
            disabled={status === "saving"}
            onClick={save}
            className={plain.main}
          >
            {status === "saving"
              ? "저장 중…"
              : initial || status === "saved"
                ? "회고 수정"
                : "회고 저장"}
          </button>
        </div>
      </div>
    </section>
  );
}

function RatingField({
  legend,
  value,
  onChange,
  low,
  high,
}: {
  legend: string;
  value: number;
  onChange: (value: number) => void;
  low: string;
  high: string;
}) {
  return (
    <fieldset>
      <legend className="text-[16px] wght-620 text-fg">{legend}</legend>
      <div className="mt-3 grid grid-cols-5 gap-2">
        {[1, 2, 3, 4, 5].map((rating) => (
          <button
            key={rating}
            type="button"
            aria-pressed={value === rating}
            aria-label={`${rating}점`}
            onClick={() => onChange(rating)}
            className={`${form.choice} h-14 text-[19px] wght-620`}
          >
            {rating}
          </button>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[15px] text-[var(--color-apple-muted)]">
        <span>{low}</span>
        <span>{high}</span>
      </div>
    </fieldset>
  );
}
