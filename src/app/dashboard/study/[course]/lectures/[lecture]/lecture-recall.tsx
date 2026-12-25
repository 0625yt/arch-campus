"use client";

import { ChevronLeft, ChevronRight, Play } from "lucide-react";
import { useState } from "react";
import plain from "@/components/plain.module.css";
import form from "@/components/tool-form.module.css";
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
    <section aria-labelledby="recall-title" className="text-fg">
      <div className="flex items-center justify-between gap-3">
        <h2 id="recall-title" className={plain.title}>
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
        className="mt-3 min-h-[60px] break-keep text-[20px] leading-[29px] wght-560 tracking-[-0.03em] [overflow-wrap:anywhere]"
      >
        {current.question}
      </p>
      <p className={plain.note}>먼저 머릿속으로 답해 보고, 교수님 설명으로 확인해 보세요.</p>
      <button
        type="button"
        onClick={() => onPlay(current.at)}
        className={`${form.soft} mt-4 w-full sm:w-auto`}
      >
        <Play size={16} fill="currentColor" strokeWidth={0} aria-hidden />
        설명 듣기 {formatClock(current.at)}
      </button>
    </section>
  );
}
