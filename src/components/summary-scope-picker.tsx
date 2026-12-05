"use client";

import type { SummaryScope } from "@/lib/summary-scope";

export function SummaryScopePicker({
  value,
  onChange,
}: {
  value: SummaryScope;
  onChange: (scope: SummaryScope) => void;
}) {
  const full = value !== "core";
  const core = value !== "full";
  return (
    <fieldset>
      <legend className="text-[12px] wght-700 text-[var(--color-apple-ink)]">요약 종류</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        <label className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--color-apple-hairline)] px-3 text-[13px] has-[:checked]:border-[var(--color-apple-action)]">
          <input
            type="checkbox"
            checked={full}
            disabled={!core}
            onChange={(event) => onChange(event.target.checked ? "both" : "core")}
          />
          전체 요약
        </label>
        <label className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--color-apple-hairline)] px-3 text-[13px] has-[:checked]:border-[var(--color-apple-action)]">
          <input
            type="checkbox"
            checked={core}
            disabled={!full}
            onChange={(event) => onChange(event.target.checked ? "both" : "full")}
          />
          핵심 요약
        </label>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-[var(--color-apple-muted)]">
        핵심 요약은 단원별 개념과 공식·조건, 복습 포인트를 중심으로 보여줘요. 두 가지를 함께 고를 수
        있어요.
      </p>
    </fieldset>
  );
}
