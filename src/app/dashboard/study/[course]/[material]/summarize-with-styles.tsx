"use client";

import { useState } from "react";
import plain from "@/components/plain.module.css";
import { SummaryScopePicker } from "@/components/summary-scope-picker";
import form from "@/components/tool-form.module.css";
import {
  MAX_STYLES_PER_REQUEST,
  STYLE_LABEL,
  STYLE_ORDER,
  type SummaryStyle,
} from "@/lib/material-policy";
import type { SummaryScope } from "@/lib/summary-scope";
import { SummarizeNowButton } from "./summarize-now-button";

/**
 * EmptySummary·SummaryErrorCard 안에 picker + 버튼을 한 묶음으로 박는 client 래퍼.
 *
 * 의도:
 *   - 서버 컴포넌트가 가진 default(과목+type에서 뽑은 추천)를 초기값으로 받음
 *   - 학생이 chip 토글해 변경하면 그 상태로 SummarizeNowButton에 styles 전달
 *   - 다른 페이지 navigate 안 함 — useState만으로 충분
 *
 * 자체 picker UI를 내장한 이유:
 *   - SummaryStylePicker는 onChange를 통해 부모에 알리는데, 부모가 client여야 동작
 *   - EmptySummary는 server 함수라 picker를 직접 못 박음 → 이 래퍼가 다리 역할
 */
export function SummarizeWithStyles({
  materialId,
  defaultStyles,
}: {
  materialId: string;
  defaultStyles: SummaryStyle[];
}) {
  const [selected, setSelected] = useState<Set<SummaryStyle>>(() => new Set(defaultStyles));

  function toggle(s: SummaryStyle) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(s)) {
        next.delete(s);
      } else {
        if (next.size >= MAX_STYLES_PER_REQUEST) return prev;
        next.add(s);
      }
      return next;
    });
  }

  const [intentNote, setIntentNote] = useState("");
  const [summaryScope, setSummaryScope] = useState<SummaryScope>("full");

  const atMax = selected.size >= MAX_STYLES_PER_REQUEST;
  const stylesArray: SummaryStyle[] = Array.from(selected);

  return (
    <div className="flex flex-col items-start gap-6">
      <SummaryScopePicker value={summaryScope} onChange={setSummaryScope} />
      <div className="w-full max-w-[560px]">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-[16px] wght-620 text-fg">정리 방식</p>
          <p className="text-[14px] text-sub">{MAX_STYLES_PER_REQUEST}개까지</p>
        </div>
        <div className={`${plain.chips} mt-3`}>
          {STYLE_ORDER.map((s) => {
            const isActive = selected.has(s);
            const disabled = !isActive && atMax;
            return (
              <button
                key={s}
                type="button"
                onClick={() => toggle(s)}
                disabled={disabled}
                aria-pressed={isActive}
                className={plain.chip}
              >
                {STYLE_LABEL[s]}
              </button>
            );
          })}
        </div>

        {/* 의도 조정 한 줄 요청 — 자료 안에서 무엇을 강조할지만. 자료 밖 생성은 서버 가드가 거부. */}
        <input
          type="text"
          value={intentNote}
          onChange={(e) => setIntentNote(e.target.value.slice(0, 120))}
          placeholder="더 바라는 점 (선택)"
          className={`${form.field} mt-3 w-full`}
        />
      </div>
      <SummarizeNowButton
        materialId={materialId}
        summaryScope={summaryScope}
        styles={stylesArray}
        intentNote={intentNote.trim()}
      />
    </div>
  );
}
