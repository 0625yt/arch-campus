"use client";

import { useId, useState } from "react";
import plain from "@/components/plain.module.css";
import { SummaryScopePicker } from "@/components/summary-scope-picker";
import form from "@/components/tool-form.module.css";
import { MAX_STYLES_PER_REQUEST, type SummaryStyle } from "@/lib/material-policy";
import type { SummaryScope } from "@/lib/summary-scope";
import { SummarizeNowButton } from "./summarize-now-button";

const SUMMARY_PRESETS: ReadonlyArray<{ style: SummaryStyle; label: string }> = [
  { style: "core", label: "시험 직전" },
  { style: "memorize", label: "암기 위주" },
  { style: "understand", label: "이해 위주" },
  { style: "analyze", label: "개념 비교" },
  { style: "calculate", label: "계산과 공식" },
  { style: "mindmap", label: "전체 구조" },
];

/**
 * 요약이 이미 만들어진 상태에서 "다시 요약"하기 위한 가벼운 입력 패널.
 *
 * UX 의도:
 *   - 요약 다 읽고 자연스럽게 스크롤한 위치에 등장 — 강요 X, "더 원하면 여기"
 *   - 빈 상태(EmptySummary)·에러 상태(SummaryErrorCard)와 같은 style 계약을 사용
 *   - 프리셋 + 한 줄 요청으로 이미 만든 요약의 강조점만 빠르게 조정
 *   - 자료 안 강조 조정만 — 자료 밖 생성은 서버 가드(intentNote 120자 cap + 프롬프트)가 거부
 *
 * 비용:
 *   - SummarizeNowButton이 그대로 호출 — POST /api/materials/{id}/summarize
 *   - 모델은 §1 모델 라우팅대로 Haiku (summarize tier). 1회당 ~$0.001.
 *   - 학생이 5번씩 누르면 누적되지만 rate limit이 ai 버킷 막아준다.
 */
export function ResummarizePanel({
  materialId,
  className,
}: {
  materialId: string;
  className?: string;
}) {
  const inputId = useId();
  const [selectedStyles, setSelectedStyles] = useState<Set<SummaryStyle>>(() => new Set());
  const [intentNote, setIntentNote] = useState("");
  const [summaryScope, setSummaryScope] = useState<SummaryScope>("full");
  const trimmed = intentNote.trim();
  const atMax = selectedStyles.size >= MAX_STYLES_PER_REQUEST;

  function toggleStyle(style: SummaryStyle) {
    setSelectedStyles((previous) => {
      const next = new Set(previous);
      if (next.has(style)) {
        next.delete(style);
      } else if (next.size < MAX_STYLES_PER_REQUEST) {
        next.add(style);
      }
      return next;
    });
  }

  return (
    <section className={className}>
      <div className="max-w-[640px]">
        <h2 className={plain.title}>요약 다시 만들기</h2>
        <p className={plain.lead}>자료 안에서 더 자세히 보고 싶은 곳을 알려 주세요.</p>
        <div className="mt-5">
          <SummaryScopePicker value={summaryScope} onChange={setSummaryScope} />
        </div>
        <fieldset className="mt-5">
          <legend className="text-[16px] wght-620 text-fg">정리 방식</legend>
          <p className="mt-1 text-[16px] text-sub">
            함께 반영할 방식을 최대 {MAX_STYLES_PER_REQUEST}개까지 고를 수 있어요.
          </p>
          <div className={`${plain.chips} mt-3`}>
            {SUMMARY_PRESETS.map((preset) => {
              const active = selectedStyles.has(preset.style);
              const disabled = !active && atMax;
              return (
                <button
                  key={preset.style}
                  type="button"
                  aria-pressed={active}
                  disabled={disabled}
                  onClick={() => toggleStyle(preset.style)}
                  className={plain.chip}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </fieldset>
        <label htmlFor={inputId} className="sr-only">
          요약에 반영할 추가 요청
        </label>
        <textarea
          id={inputId}
          rows={3}
          maxLength={120}
          value={intentNote}
          onChange={(e) => setIntentNote(e.target.value.slice(0, 120))}
          placeholder="예: 3~5장은 자세히, 차이점은 비교표로, 과정은 단계 도식으로. 영어 예문은 유지"
          className={`${form.field} mt-4 w-full`}
        />
        <p className={plain.note}>
          비교표와 단계 도식은 자료에 근거가 있을 때 함께 정리하고 PDF에도 담아요.
        </p>
        <div className="mt-5 flex items-start justify-between gap-3">
          <p className="flex min-h-[46px] items-center text-[16px] text-sub">
            {trimmed.length}/120
          </p>
          <SummarizeNowButton
            materialId={materialId}
            summaryScope={summaryScope}
            styles={Array.from(selectedStyles)}
            intentNote={trimmed || undefined}
          />
        </div>
      </div>
    </section>
  );
}
