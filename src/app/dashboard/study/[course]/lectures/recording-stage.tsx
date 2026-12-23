"use client";

import { Pause, Play } from "lucide-react";
import { useId, useState } from "react";
import { PEAK_INTERVAL_MS, type useLectureRecorder } from "@/lib/hooks/use-lecture-recorder";
import { formatClock, LECTURE_TRANSCRIBE_MAX_SECONDS } from "@/lib/lecture-recording";
import { LiveWave } from "./live-wave";

type Recorder = ReturnType<typeof useLectureRecorder>;

/** One tap each; the note tells the summary why the moment was marked. */
const STAMPS = [
  { label: "중요해요", kind: "important", note: "" },
  { label: "시험에 나와요", kind: "important", note: "시험에 나온다고 함" },
  { label: "모르겠어요", kind: "important", note: "이해가 안 된 부분" },
] as const;

function statusLine(recorder: Recorder): string {
  if (recorder.interrupted) return "마이크가 잠시 끊겼어요. 다른 앱이나 통화를 확인해 주세요";
  if (recorder.state === "paused") return "잠시 멈춤";
  const left = LECTURE_TRANSCRIBE_MAX_SECONDS - recorder.elapsed;
  if (left <= 5 * 60) return `${Math.max(1, Math.ceil(left / 60))}분 뒤 자동으로 끝나요`;
  return "녹음 중";
}

/** The whole screen while a class is being recorded: time, sound, and marks within thumb reach. */
export function RecordingStage({
  recorder,
  courseName,
  liveOn,
  error,
  onStop,
}: {
  recorder: Recorder;
  courseName: string;
  liveOn: boolean;
  error: string | null;
  onStop: () => void;
}) {
  const memoId = useId();
  const [memo, setMemo] = useState("");
  const paused = recorder.state === "paused";
  const lastMark = recorder.bookmarks.at(-1);
  const caption = recorder.interim || recorder.liveLines.at(-1)?.text;

  return (
    <section
      aria-label="녹음 중"
      className="glass-card home-glass home-glass-ink flex min-h-[min(620px,calc(100dvh-190px))] flex-col p-5 sm:p-8"
    >
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 break-words text-[15px] wght-600">{courseName}</p>
        <p
          role="status"
          className={`max-w-[60%] shrink-0 break-keep text-right text-[14px] wght-600 ${paused ? "text-white/70" : "text-[#FF8A80]"}`}
        >
          {statusLine(recorder)}
        </p>
      </div>

      <div className="flex flex-1 flex-col justify-center py-6">
        <p className="text-center text-[68px] leading-none wght-450 tabular-nums tracking-[-0.045em] sm:text-[88px]">
          {formatClock(recorder.elapsed)}
        </p>
        <div className="mt-6">
          <LiveWave
            getPeaks={recorder.getPeaks}
            getLevel={recorder.getLevel}
            intervalMs={PEAK_INTERVAL_MS}
            active={!paused}
          />
        </div>
        <p
          aria-live="off"
          className="mx-auto mt-4 line-clamp-2 min-h-[44px] max-w-[560px] break-keep text-center text-[15px] leading-[22px] text-white/70"
        >
          {liveOn ? (caption ?? "말소리가 들리면 여기에 글로 보여요") : ""}
        </p>
      </div>

      <fieldset className="grid grid-cols-3 gap-2" aria-label="지금 부분 표시">
        {STAMPS.map((stamp) => (
          <button
            key={stamp.label}
            type="button"
            onClick={() => {
              recorder.mark(stamp.kind, stamp.note);
              navigator.vibrate?.(15);
            }}
            className="min-h-[60px] break-keep rounded-[18px] bg-white/10 px-1 text-[15px] wght-600 transition-[background-color,transform] active:scale-[0.96] active:bg-white/25"
          >
            {stamp.label}
          </button>
        ))}
      </fieldset>
      <form
        className="mt-2 flex items-center gap-2 rounded-[18px] bg-white/10 pr-1.5 pl-4 focus-within:bg-white/15"
        onSubmit={(e) => {
          e.preventDefault();
          if (!memo.trim()) return;
          recorder.mark("memo", memo.trim());
          setMemo("");
        }}
      >
        <label htmlFor={memoId} className="sr-only">
          지금 부분에 메모
        </label>
        <input
          id={memoId}
          value={memo}
          maxLength={300}
          onChange={(e) => setMemo(e.target.value)}
          placeholder="메모를 남기면 이 시각에 붙어요"
          className="min-h-[52px] min-w-0 flex-1 bg-transparent text-[16px] text-white outline-none placeholder:text-white/55"
        />
        {memo.trim() ? (
          <button
            type="submit"
            className="min-h-11 shrink-0 rounded-[14px] bg-white px-4 text-[14px] wght-600 text-[#1d1d1f]"
          >
            남기기
          </button>
        ) : null}
      </form>
      <p role="status" className="mt-2 min-h-5 break-words text-center text-[13px] text-white/70">
        {lastMark
          ? `${formatClock(lastMark.at)}에 표시했어요. 모두 ${recorder.bookmarks.length}개`
          : ""}
      </p>

      <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center">
        <button
          type="button"
          onClick={paused ? recorder.resume : recorder.pause}
          className="grid h-14 w-14 place-items-center justify-self-center rounded-full bg-white/10 active:scale-95"
          aria-label={paused ? "이어서 녹음" : "잠시 멈춤"}
        >
          {paused ? <Play size={22} aria-hidden /> : <Pause size={22} aria-hidden />}
        </button>
        <button
          type="button"
          onClick={onStop}
          aria-label="녹음 끝내기"
          className="grid h-[76px] w-[76px] place-items-center rounded-full border-[3px] border-white/85 active:scale-95"
        >
          <span className="h-7 w-7 rounded-[8px] bg-[#FF453A]" />
        </button>
        <span className="justify-self-center text-center text-[13px] text-white/70">
          {paused ? "멈춘 동안은" : "10초마다"}
          <br />
          {paused ? "담기지 않아요" : "자동 저장"}
        </span>
      </div>
      {error ? (
        <p role="alert" className="mt-3 text-center text-[14px] text-[#FF8A80]">
          {error}
        </p>
      ) : null}
    </section>
  );
}
