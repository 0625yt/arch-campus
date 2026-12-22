"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { type HighlightPoint, type LectureHighlight, spokenLength } from "@/lib/lecture-highlights";
import { formatClock } from "@/lib/lecture-recording";
import type { LecturePlayerApi } from "./lecture-player";

const REASON: Record<HighlightPoint["reason"], string> = {
  exam: "시험 언급",
  explicit: "교수님 강조",
  repeated: "여러 번 반복",
  bookmark: "내가 표시",
};

const SHOWN_FIRST = 5;

/** The lecture in a few minutes: only the stretches the professor or the student marked. */
export function LectureHighlightsCard({
  highlights,
  player,
}: {
  highlights: LectureHighlight[];
  player: LecturePlayerApi;
}) {
  const total = highlights.reduce((sum, item) => sum + item.end - item.start, 0);
  const { reelIndex, endReel } = player;
  const playing = reelIndex !== null;
  const ranges = useMemo(() => highlights.map(({ start, end }) => ({ start, end })), [highlights]);
  const rangesKey = ranges.map((range) => `${range.start}-${range.end}`).join();
  // Reorganized notes change the list, so the old stretches must not keep playing.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the list is replaced.
  useEffect(() => endReel, [rangesKey, endReel]);
  const [showAll, setShowAll] = useState(false);
  const all = showAll || highlights.length <= SHOWN_FIRST + 1 || (reelIndex ?? 0) >= SHOWN_FIRST;
  return (
    <section
      aria-labelledby="highlight-title"
      className="glass-card home-glass overflow-hidden text-fg"
    >
      <div className="flex items-center gap-4 p-5 sm:p-6">
        <div className="min-w-0 flex-1">
          <h2
            id="highlight-title"
            className="break-keep text-[24px] leading-tight wght-600 tracking-[-0.025em]"
          >
            중요한 곳만 듣기
          </h2>
          <p className="mt-1 break-keep text-[15px] text-fg-muted">
            {spokenLength(player.duration)} 수업을 {spokenLength(total)}
            {total % 60 === 0 || total >= 600 ? "으로" : "로"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => (playing ? player.toggle() : player.playReel(ranges, 0))}
          aria-label={playing && player.playing ? "일시정지" : "중요한 곳만 이어 듣기"}
          className="grid h-[60px] w-[60px] shrink-0 place-items-center rounded-full bg-accent text-on-accent transition-transform active:scale-95"
        >
          {playing && player.playing ? (
            <Pause size={24} fill="currentColor" strokeWidth={0} aria-hidden />
          ) : (
            <Play size={24} fill="currentColor" strokeWidth={0} className="ml-1" aria-hidden />
          )}
        </button>
      </div>
      <ol>
        {(all ? highlights : highlights.slice(0, SHOWN_FIRST)).map((item, index) => {
          const current = index === player.reelIndex;
          return (
            <li key={item.start} className="border-t border-fg/10">
              <button
                type="button"
                aria-current={current ? "true" : undefined}
                aria-label={`${formatClock(item.start)}, ${item.points.map((p) => p.point).join(", ")}, 여기부터 듣기`}
                onClick={() => player.playReel(ranges, index)}
                className={`flex w-full gap-4 px-5 py-4 text-left transition-colors sm:px-6 ${current ? "bg-accent-soft" : "active:bg-fg/5"}`}
              >
                <span
                  className={`w-12 shrink-0 pt-px text-[15px] tabular-nums ${current ? "wght-600 text-accent" : "text-fg-muted"}`}
                >
                  {formatClock(item.start)}
                </span>
                <span className="min-w-0 flex-1 space-y-3">
                  {item.points.map((p) => (
                    <span key={`${p.reason}-${p.point}-${p.quote}`} className="block">
                      <span className="block break-keep text-[16px] leading-snug wght-600 [overflow-wrap:anywhere]">
                        {p.point}
                      </span>
                      {p.quote && p.quote !== p.point ? (
                        <span className="mt-1 block break-keep text-[15px] leading-relaxed text-fg-muted [overflow-wrap:anywhere]">
                          “{p.quote}”
                        </span>
                      ) : null}
                      <span
                        className={`mt-1.5 block text-[13px] wght-600 ${p.reason === "bookmark" ? "text-accent" : "text-warn"}`}
                      >
                        {REASON[p.reason]}
                      </span>
                    </span>
                  ))}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {all ? null : (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="min-h-[52px] w-full border-t border-fg/10 text-[15px] wght-600 text-accent active:bg-fg/5"
        >
          {highlights.length}곳 모두 보기
        </button>
      )}
    </section>
  );
}
