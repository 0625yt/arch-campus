"use client";

import { Search } from "lucide-react";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  activeSegmentIndex,
  formatClock,
  type LectureBookmarkT,
  type TranscriptSegmentT,
} from "@/lib/lecture-recording";
import type { LecturePlayerApi } from "./lecture-player";

const Row = memo(function Row({
  segment,
  index,
  active,
  marked,
  memo,
  onPlay,
}: {
  segment: TranscriptSegmentT;
  index: number;
  active: boolean;
  marked: boolean;
  /** The student's memos written during this sentence, joined; empty when none. */
  memo: string;
  onPlay: (time: number) => void;
}) {
  return (
    <li data-index={index}>
      <button
        type="button"
        onClick={() => onPlay(segment.start)}
        aria-current={active ? "true" : undefined}
        className={`flex min-h-11 w-full gap-3 rounded-[14px] px-2.5 py-2.5 text-left text-[16px] leading-[1.6] text-fg transition-colors duration-200 ${active ? "bg-highlight" : "hover:bg-surface"}`}
      >
        <span
          className={`w-12 shrink-0 pt-px text-[14px] tabular-nums ${active ? "font-semibold text-accent" : "text-fg-muted"}`}
        >
          {formatClock(segment.start)}
        </span>
        <span className="min-w-0 break-keep [overflow-wrap:anywhere]">
          <span
            className={
              marked ? "box-decoration-clone rounded-[4px] bg-warn-soft px-0.5 text-fg" : ""
            }
          >
            {segment.text}
          </span>
          {memo ? (
            <span className="mt-1 block text-[14px] wght-600 text-accent">{memo}</span>
          ) : null}
        </span>
      </button>
    </li>
  );
});

export function LectureTranscript({
  transcript,
  player,
  processing,
  visible,
  markedAt,
  bookmarks,
}: {
  transcript: TranscriptSegmentT[];
  player: LecturePlayerApi;
  processing: boolean;
  /** Which tab is open on small screens; jump to the current line when this one opens. */
  visible: boolean;
  /** Times the professor stressed something. */
  markedAt: number[];
  bookmarks: LectureBookmarkT[];
}) {
  const { onTime, getTime, playFrom, playing } = player;
  const listRef = useRef<HTMLOListElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(-1);
  // Follows playback until the student scrolls the list by hand.
  const [follow, setFollow] = useState(true);

  useEffect(() => {
    const update = (time: number) => setActive(activeSegmentIndex(transcript, time));
    update(getTime());
    return onTime(update);
  }, [getTime, onTime, transcript]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return transcript
      .map((segment, index) => ({ segment, index }))
      .filter(({ segment }) => !q || segment.text.toLowerCase().includes(q));
  }, [query, transcript]);

  const marked = useMemo(
    () => new Set(markedAt.map((at) => activeSegmentIndex(transcript, at))),
    [markedAt, transcript],
  );
  const memos = useMemo(() => {
    const byRow = new Map<number, string>();
    for (const mark of bookmarks) {
      if (!mark.note) continue;
      const index = Math.max(0, activeSegmentIndex(transcript, mark.at));
      const text = `${mark.kind === "memo" ? "내 메모" : "내 표시"}: ${mark.note}`;
      byRow.set(index, [byRow.get(index), text].filter(Boolean).join(", "));
    }
    return byRow;
  }, [bookmarks, transcript]);

  // Scrolls only the list, never the page around it.
  const showActive = useCallback((index: number, smooth: boolean) => {
    const list = listRef.current;
    const row = list?.querySelector<HTMLElement>(`[data-index="${index}"]`);
    if (!list || !row) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    list.scrollTo({
      top: row.offsetTop - list.clientHeight / 3,
      behavior: smooth && !calm ? "smooth" : "auto",
    });
  }, []);
  useEffect(() => {
    if (follow && playing && !query && active >= 0) showActive(active, true);
  }, [active, follow, playing, query, showActive]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the tab opens.
  useEffect(() => {
    if (visible && follow && active >= 0) showActive(active, false);
  }, [visible]);

  const play = useCallback(
    (time: number) => {
      setFollow(true);
      playFrom(time);
    },
    [playFrom],
  );
  const release = () => {
    if (playing) setFollow(false);
  };

  return (
    <>
      {/* The button sits outside the list so it can never appear under a finger mid-tap. */}
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h2 id="tr-title" className="px-1 text-[20px] wght-600 tracking-[-0.02em] text-fg">
          받아쓰기
        </h2>
        {!follow && playing && !query ? (
          <button
            type="button"
            onClick={() => {
              setFollow(true);
              showActive(active, true);
            }}
            className="min-h-11 rounded-lg px-3 text-sm font-semibold text-accent hover:bg-accent-soft"
          >
            지금 듣는 곳으로
          </button>
        ) : null}
      </div>
      <div className="relative mt-1">
        <Search
          size={15}
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-fg-subtle"
          aria-hidden
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="받아쓰기에서 찾기"
          aria-label="받아쓰기에서 찾기"
          className="min-h-12 w-full rounded-[16px] border border-line bg-bg pr-3 pl-10 text-[16px] focus:border-accent focus:outline-none"
        />
      </div>
      {transcript.length ? (
        <div className="relative mt-2">
          <ol
            ref={listRef}
            onWheel={release}
            onTouchMove={release}
            onPointerDown={(e) => {
              // Only the scrollbar; a tap on a sentence is handled by the sentence.
              if (e.target === e.currentTarget) release();
            }}
            onKeyDown={(e) => {
              if (/^(Tab|Arrow|Page|Home|End)/.test(e.key)) release();
            }}
            className="relative max-h-[calc(100dvh-400px)] min-h-[260px] space-y-0.5 overflow-y-auto rounded-[24px] border border-line bg-bg p-2 lg:max-h-[calc(100dvh-300px)]"
          >
            {rows.map(({ segment, index }) => (
              <Row
                key={`${segment.start}-${index}`}
                segment={segment}
                index={index}
                active={index === active}
                marked={marked.has(index)}
                memo={memos.get(index) ?? ""}
                onPlay={play}
              />
            ))}
            {rows.length === 0 ? (
              <li className="px-2 py-3 text-sm text-fg-muted">찾는 말이 없어요.</li>
            ) : null}
          </ol>
        </div>
      ) : (
        <p className="mt-3 text-sm text-fg-muted">
          {processing ? "받아쓰는 중이에요." : "받아쓰기가 없어요."}
        </p>
      )}
    </>
  );
}
