"use client";

import { ChevronLeft, ChevronRight, Play } from "lucide-react";
import { useState } from "react";
import { formatClock } from "@/lib/lecture-recording";

/** Recall first, then hear the professor's own answer: one question at a time. */
export function LectureRecall({
  questions,
  onPlay,
}: {
  questions: { question: string; at: number }[];
  onPlay: (time: number) => void;
}) {
  const [index, setIndex] = useState(0);
  const current = questions[Math.min(index, questions.length - 1)];
  if (!current) return null;
  const step = (delta: number) =>
    setIndex((i) => (i + delta + questions.length) % questions.length);
  return (
    <section aria-labelledby="recall-title" className="glass-card home-glass p-5 text-fg sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 id="recall-title" className="text-[20px] wght-600 tracking-[-0.02em]">
          떠올려 보기
        </h2>
        {questions.length > 1 ? (
          <div className="-mr-2 flex items-center text-[14px] tabular-nums text-fg-muted">
            <button
              type="button"
              onClick={() => step(-1)}
              aria-label="이전 질문"
              className="grid h-11 w-11 place-items-center"
            >
              <ChevronLeft size={20} aria-hidden />
            </button>
            {index + 1} / {questions.length}
            <button
              type="button"
              onClick={() => step(1)}
              aria-label="다음 질문"
              className="grid h-11 w-11 place-items-center"
            >
              <ChevronRight size={20} aria-hidden />
            </button>
          </div>
        ) : null}
      </div>
      <p
        aria-live="polite"
        className="mt-3 min-h-[60px] break-keep text-[21px] leading-[1.42] wght-600 tracking-[-0.015em] [overflow-wrap:anywhere]"
      >
        {current.question}
      </p>
      <p className="mt-2 break-keep text-[14px] text-fg-muted">
        먼저 머릿속으로 답해 보고, 교수님 설명으로 확인해 보세요.
      </p>
      <button
        type="button"
        onClick={() => onPlay(current.at)}
        className="mt-4 inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-fg/[0.07] px-6 text-[16px] wght-600 transition-transform active:scale-[0.98]"
      >
        <Play size={16} fill="currentColor" strokeWidth={0} aria-hidden />
        설명 듣기 {formatClock(current.at)}
      </button>
    </section>
  );
}
