"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import plain from "@/components/plain.module.css";
import form from "@/components/tool-form.module.css";
import { formatClock } from "@/lib/lecture-recording";

/** Recall first, then check with the professor's own words. What did not come back is marked. */
export function LectureRecall({
  questions,
  onPlay,
  isForgotten,
  onForgot,
}: {
  questions: { question: string; at: number }[];
  onPlay: (time: number) => void;
  isForgotten: (question: { question: string; at: number }) => boolean;
  /** Adds the moment to the student's marks, so it comes back in the short replay. */
  onForgot: (question: { question: string; at: number }) => void;
}) {
  const [index, setIndex] = useState(0);
  const current = questions[Math.min(index, questions.length - 1)];
  if (!current) return null;
  const step = (delta: number) =>
    setIndex((i) => (i + delta + questions.length) % questions.length);
  const marked = isForgotten(current);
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
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onPlay(current.at)}
          className={`${form.soft} flex-1 sm:flex-none`}
        >
          {formatClock(current.at)} 설명 확인
        </button>
        <button
          type="button"
          disabled={marked}
          onClick={() => onForgot(current)}
          className={`${form.soft} flex-1 sm:flex-none`}
        >
          {marked ? "표시했어요" : "아직 몰라요"}
        </button>
      </div>
      <p className={plain.note}>아직 모르는 건 표시해 두면 중요한 곳에 같이 모여요.</p>
    </section>
  );
}
