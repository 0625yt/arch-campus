"use client";

import { ArrowRight, FileText, ListTree } from "lucide-react";
import { type ReactNode, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type OutputMode = "outline" | "draft";

export function OutputChoice({
  value,
  onChange,
  kind,
}: {
  value: OutputMode;
  onChange: (mode: OutputMode) => void;
  kind: "report" | "slides";
}) {
  const report = kind === "report";
  const options = [
    {
      value: "outline",
      label: report ? "목차와 작성 가이드" : "슬라이드 구성",
      detail: report
        ? "섹션 순서, 쪽수 배분, 내가 답할 질문"
        : "슬라이드별 요점, 시간 배분, 발표 메모",
      Icon: ListTree,
    },
    {
      value: "draft",
      label: report ? "리포트 초안" : "슬라이드와 발표 대본",
      detail: report
        ? "내 메모와 원문 근거에서 출발하는 본문"
        : "내 메모와 원문 근거에 연결한 발표자 노트",
      Icon: FileText,
    },
  ] as const;

  return (
    <fieldset className="mt-5 min-w-0">
      <legend className="text-sm wght-650 text-fg">받을 결과</legend>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {options.map(({ value: option, label, detail, Icon }) => (
          <button
            key={option}
            type="button"
            aria-pressed={value === option}
            onClick={() => onChange(option)}
            className="flex min-h-16 items-start gap-2.5 rounded-lg border border-line bg-bg px-3 py-2.5 text-left hover:border-line-strong hover:bg-surface aria-pressed:border-accent aria-pressed:bg-[var(--color-apple-action-soft)]"
          >
            <Icon size={17} aria-hidden className="mt-0.5 shrink-0 text-accent" />
            <span className="min-w-0">
              <span className="block text-sm wght-650 text-fg">{label}</span>
              <span className="mt-0.5 block break-keep text-xs leading-relaxed text-fg-muted">
                {detail}
              </span>
            </span>
          </button>
        ))}
      </div>
      {value === "draft" && (
        <p className="mt-2 text-xs leading-relaxed text-fg-muted">
          초안에 반영할 내 메모와 자료를 연결하세요. 근거가 부족한 부분에는 작성 가이드가 남아요.
        </p>
      )}
    </fieldset>
  );
}

export function ResultTabs({
  label,
  panels,
  active: controlledActive,
  onActiveChange,
}: {
  label: string;
  panels: { label: string; content: ReactNode }[];
  /** Optional controlled tab, e.g. so "내 표현으로 다시 쓰기" can open the editor tab. */
  active?: number;
  onActiveChange?: (index: number) => void;
}) {
  const id = useId();
  const [ownActive, setOwnActive] = useState(0);
  const active = controlledActive ?? ownActive;
  const setActive = (index: number) => {
    setOwnActive(index);
    onActiveChange?.(index);
  };
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  return (
    <div className="min-w-0">
      <div
        role="tablist"
        aria-label={label}
        className="grid grid-cols-3 gap-1 rounded-lg border border-line bg-surface-strong p-1"
      >
        {panels.map((panel, index) => (
          <button
            key={panel.label}
            ref={(node) => {
              tabRefs.current[index] = node;
            }}
            id={`${id}-tab-${index}`}
            type="button"
            role="tab"
            aria-selected={index === active}
            aria-controls={`${id}-panel-${index}`}
            tabIndex={index === active ? 0 : -1}
            onClick={() => setActive(index)}
            onKeyDown={(event) => {
              let next: number;
              if (event.key === "ArrowLeft") next = (index + panels.length - 1) % panels.length;
              else if (event.key === "ArrowRight") next = (index + 1) % panels.length;
              else if (event.key === "Home") next = 0;
              else if (event.key === "End") next = panels.length - 1;
              else return;
              event.preventDefault();
              setActive(next);
              tabRefs.current[next]?.focus();
            }}
            className="min-h-11 min-w-0 break-keep rounded-md px-1.5 text-center text-xs wght-620 text-fg-muted transition-colors hover:text-fg aria-selected:bg-bg aria-selected:text-fg sm:text-sm"
          >
            {panel.label}
          </button>
        ))}
      </div>
      {panels.map((panel, index) => (
        <div
          key={panel.label}
          id={`${id}-panel-${index}`}
          aria-labelledby={`${id}-tab-${index}`}
          role="tabpanel"
          hidden={index !== active}
          className="mt-3 space-y-3"
        >
          {panel.content}
        </div>
      ))}
    </div>
  );
}

export function RequestReview({
  fields,
  file,
}: {
  fields: { label: string; value: string }[];
  file: string;
}) {
  return (
    <section className="mt-6 min-w-0 rounded-xl border border-line bg-surface px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm wght-650 text-fg">요청 확인</h3>
        <span className="inline-flex items-center gap-1.5 text-xs wght-620 text-accent">
          <ArrowRight size={14} aria-hidden />
          {file}
        </span>
      </div>
      <dl className="mt-3 grid gap-2 text-sm">
        {fields.map(({ label, value }) => (
          <div key={label} className="grid grid-cols-[5rem_minmax(0,1fr)] items-baseline gap-x-2">
            <dt className="text-xs wght-560 text-fg-muted">{label}</dt>
            <dd className="whitespace-pre-wrap break-words text-fg">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function NumericChoice({
  label,
  value,
  onChange,
  presets,
  min,
  max,
  unit,
  step = 1,
  emptyByDefault = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  presets: readonly number[];
  min: number;
  max: number;
  unit: string;
  step?: number | "any";
  emptyByDefault?: boolean;
}) {
  const hintId = useId();
  return (
    <fieldset className="min-w-0">
      <legend className="text-sm wght-650 text-fg">{label}</legend>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {emptyByDefault && (
          <button
            type="button"
            aria-pressed={value === ""}
            onClick={() => onChange("")}
            className="min-h-11 rounded-lg border border-line px-3 text-sm text-fg-muted hover:bg-surface-strong aria-pressed:border-accent aria-pressed:bg-[var(--color-apple-action-soft)] aria-pressed:text-fg"
          >
            자동
          </button>
        )}
        {presets.map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => onChange(String(preset))}
            aria-pressed={value !== "" && Number(value) === preset}
            className="min-h-11 rounded-lg border border-line px-3 text-sm text-fg-muted hover:bg-surface-strong aria-pressed:border-accent aria-pressed:bg-[var(--color-apple-action-soft)] aria-pressed:text-fg"
          >
            {preset}
            {unit}
          </button>
        ))}
        <label className="inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-lg border border-line bg-bg px-3 text-xs text-fg-muted focus-within:border-accent">
          직접 입력
          <input
            aria-label={`${label} 직접 입력`}
            aria-describedby={hintId}
            type="number"
            min={min}
            max={max}
            step={step}
            inputMode={step === 1 ? "numeric" : "decimal"}
            value={value}
            onChange={(event) => onChange(event.currentTarget.value)}
            placeholder={emptyByDefault ? "자동" : String(min)}
            className={cn("min-h-10 w-14 focus:outline-none", value ? "text-fg" : "text-fg-muted")}
          />
          {unit}
        </label>
      </div>
      <p id={hintId} className="mt-2 text-xs text-fg-muted">
        {min}~{max}
        {unit}
        {emptyByDefault && " · 자동은 발표 시간에 맞춰 추천해요."}
      </p>
    </fieldset>
  );
}
