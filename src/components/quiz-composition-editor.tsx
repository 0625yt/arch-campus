"use client";
import { useId, useState } from "react";
import {
  allocateKindCounts,
  emptyKindCounts,
  KIND_LABELS,
  parseQuizComposition,
  QUIZ_KINDS,
  type QuizCompositionT,
  resolveQuizComposition,
} from "@/lib/quiz-composition";

export function QuizCompositionEditor({
  value,
  onChange,
  onPendingChange,
  disabled = false,
  totalHint,
}: {
  value: QuizCompositionT | null;
  onChange: (value: QuizCompositionT | null) => void;
  onPendingChange?: (pending: boolean) => void;
  disabled?: boolean;
  totalHint?: number;
}) {
  const id = useId();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const result = value ? resolveQuizComposition(value) : null;
  function edit(next: QuizCompositionT | null) {
    setText("");
    setError("");
    onPendingChange?.(false);
    onChange(
      next?.mode === "counts"
        ? { ...next, total: QUIZ_KINDS.reduce((n, k) => n + next.values[k], 0) }
        : next,
    );
  }
  const inputClass =
    "mt-1 block w-full rounded-lg border border-[var(--color-apple-hairline)] bg-[var(--color-bg)] px-3 py-2 text-base text-[var(--color-fg)]";
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-3 text-sm" data-quiz-composition>
      <legend className="mb-2 font-semibold">유형별 개수·비율</legend>
      <label htmlFor={`${id}-text`} className="block">
        구성 조건 입력
      </label>
      <input
        id={`${id}-text`}
        className={inputClass}
        value={text}
        maxLength={800}
        placeholder="객관식 10문제, 서술형 10문제"
        onChange={(e) => {
          setText(e.target.value);
          setError("");
          onPendingChange?.(!!e.target.value.trim());
        }}
      />
      <p className="text-xs leading-relaxed text-[var(--color-fg-muted)]">
        예: 총 20문제, 객관식 50%, 서술형 50% · 비율은 문항 수 기준입니다. 나머지 유형과 총문제 수는
        임의로 정하지 않습니다.
      </p>
      <button
        type="button"
        className="min-h-11 rounded-lg border border-[var(--color-apple-hairline)] px-3"
        disabled={!text.trim() || disabled}
        onClick={() => {
          const parsed = parseQuizComposition(text, value?.total ?? totalHint ?? null);
          if (!parsed.value) {
            setError(parsed.error ?? "입력을 확인해주세요.");
            return;
          }
          onChange(parsed.value);
          onPendingChange?.(false);
          setText("");
          setError("");
        }}
      >
        입력한 구성 적용
      </button>
      {value ? (
        <>
          <div className="flex flex-wrap gap-4">
            <label className="min-w-32 flex-1">
              설정 방식
              <select
                className={inputClass}
                value={value.mode}
                onChange={(e) => {
                  const mode = e.target.value as QuizCompositionT["mode"];
                  const resolved = resolveQuizComposition(value);
                  edit({
                    mode,
                    total: resolved.ok ? resolved.total : value.total,
                    values:
                      mode === "percent"
                        ? allocateKindCounts(value.values, 100)
                        : resolved.ok
                          ? resolved.counts
                          : emptyKindCounts(),
                  });
                }}
              >
                <option value="counts">유형별 개수</option>
                <option value="percent">유형별 비율</option>
              </select>
            </label>
            {value.mode === "percent" && (
              <label className="min-w-32 flex-1">
                총문제 수
                <input
                  className={inputClass}
                  type="number"
                  min={1}
                  max={50}
                  value={value.total ?? ""}
                  onChange={(e) =>
                    edit({ ...value, total: e.target.value ? Number(e.target.value) : null })
                  }
                />
              </label>
            )}
          </div>
          <div className="grid grid-cols-3 gap-3">
            {QUIZ_KINDS.map((kind) => (
              <label key={kind}>
                {KIND_LABELS[kind]} {value.mode === "counts" ? "개수" : "비율 (%)"}
                <input
                  className={inputClass}
                  type="number"
                  min={0}
                  max={value.mode === "counts" ? 50 : 100}
                  step={1}
                  value={value.values[kind]}
                  onChange={(e) =>
                    edit({ ...value, values: { ...value.values, [kind]: Number(e.target.value) } })
                  }
                />
              </label>
            ))}
          </div>
          {result?.ok ? (
            <div
              role="status"
              className="rounded-lg bg-[var(--color-accent-soft)] p-3 leading-relaxed text-[var(--color-fg)]"
            >
              총 {result.total}문제 ·{" "}
              {QUIZ_KINDS.filter((k) => result.counts[k] > 0)
                .map((k) => `${KIND_LABELS[k]} ${result.counts[k]}문제`)
                .join(" · ")}
              {value.mode === "percent" && (
                <p className="mt-1 text-xs">
                  문항 수가 나누어떨어지지 않으면 소수점 나머지가 큰 유형부터 1개씩 배분합니다.
                  동률은 객관식·단답형·서술형 순서입니다.
                </p>
              )}
            </div>
          ) : (
            <p role="alert" className="text-[var(--color-urgent-strong)]">
              {result?.error}
            </p>
          )}
          <button
            type="button"
            className="min-h-11 underline underline-offset-2"
            onClick={() => edit(null)}
          >
            유형별 구성 해제
          </button>
        </>
      ) : (
        <button
          type="button"
          className="ml-3 min-h-11 underline underline-offset-2"
          onClick={() =>
            edit({
              mode: "counts",
              total: 5,
              values: { ...emptyKindCounts(), "multiple-choice": 5 },
            })
          }
        >
          개수·비율 직접 설정
        </button>
      )}
      {error && (
        <p role="alert" className="text-[var(--color-urgent-strong)]">
          {error}
        </p>
      )}
      {!!text.trim() && (
        <p role="status" className="text-xs">
          입력한 구성을 적용한 후 저장하거나 생성해주세요.
        </p>
      )}
    </fieldset>
  );
}
