"use client";

import plain from "@/components/plain.module.css";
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
      <legend className="text-[16px] wght-620 text-fg">요약 종류</legend>
      <div className={`${plain.chips} mt-3`}>
        <label className={plain.chip}>
          <input
            type="checkbox"
            className="sr-only"
            checked={full}
            disabled={!core}
            onChange={(event) => onChange(event.target.checked ? "both" : "core")}
          />
          전체 요약
        </label>
        <label className={plain.chip}>
          <input
            type="checkbox"
            className="sr-only"
            checked={core}
            disabled={!full}
            onChange={(event) => onChange(event.target.checked ? "both" : "full")}
          />
          핵심 요약
        </label>
      </div>
      <p className={plain.note}>
        핵심 요약은 단원별 개념과 공식, 조건, 복습 포인트를 중심으로 보여줘요. 두 가지를 함께 고를
        수 있어요.
      </p>
    </fieldset>
  );
}
