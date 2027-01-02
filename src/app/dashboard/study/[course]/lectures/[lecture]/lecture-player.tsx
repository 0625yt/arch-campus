"use client";

import { Pause, Play } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import plain from "@/components/plain.module.css";
import { SoftLoader } from "@/components/soft-loader";
import { formatClock, type LectureBookmarkT, type LectureNotes } from "@/lib/lecture-recording";
import { loadLectureAudio, loadLecturePeaks, saveLectureAudio } from "@/lib/lecture-store";

const RATES = [1, 1.25, 1.5, 1.75, 2];
/** Phones can drop a seek made before the file is playable; repeat it a few times. */
const SEEK_TRIES = 4;
const SEEK_TOLERANCE = 1;

type AudioStatus = "loading" | "ready" | "missing" | "error";

export interface PlayRange {
  start: number;
  end: number;
}

export interface LecturePlayerApi {
  status: AudioStatus;
  playing: boolean;
  rate: number;
  duration: number;
  peaks: number[] | null;
  getTime: () => number;
  /** Called every frame while playing, so the page itself does not re-render. */
  onTime: (listener: (time: number) => void) => () => void;
  /** Moves and plays: tapping a sentence or a time. */
  playFrom: (time: number) => void;
  /** Moves only: dragging the bar or skipping. */
  moveTo: (time: number) => void;
  toggle: () => void;
  nextRate: () => void;
  /** Plays only the given stretches, one after another; any other seek ends it. */
  playReel: (ranges: PlayRange[], index: number) => void;
  endReel: () => void;
  /** Which stretch is playing, or null during normal playback. */
  reelIndex: number | null;
  attach: (file: File) => Promise<void>;
}

export function useLecturePlayer(recordingId: string, durationSeconds: number): LecturePlayerApi {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const listeners = useRef(new Set<(time: number) => void>());
  const pending = useRef<{ time: number; tries: number } | null>(null);
  const wantPlay = useRef(false);
  const reel = useRef<{ ranges: PlayRange[]; index: number } | null>(null);
  const [reelIndex, setReelIndex] = useState<number | null>(null);
  const statusRef = useRef<AudioStatus>("loading");
  const rateRef = useRef(1);
  const [status, setStatusState] = useState<AudioStatus>("loading");
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const [peaks, setPeaks] = useState<number[] | null>(null);
  const [mediaDuration, setMediaDuration] = useState<number | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const duration = mediaDuration ?? durationSeconds;
  const durationRef = useRef(duration);
  useEffect(() => {
    durationRef.current = duration;
  }, [duration]);

  const getTime = useCallback(
    () => pending.current?.time ?? audioRef.current?.currentTime ?? 0,
    [],
  );
  const emit = useCallback(() => {
    const time = getTime();
    for (const listener of listeners.current) listener(time);
  }, [getTime]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reloadKey re-runs the loader after a file is attached.
  useEffect(() => {
    let cancelled = false;
    let url: string | null = null;
    let frame = 0;
    const setStatus = (next: AudioStatus) => {
      if (next === "missing" || next === "error") {
        reel.current = null;
        setReelIndex(null);
      }
      statusRef.current = next;
      setStatusState(next);
    };
    const audio = new Audio();
    audio.preload = "metadata";
    audioRef.current = audio;
    setStatus("loading");

    const applySeek = () => {
      const seek = pending.current;
      if (!seek || audio.readyState < 1) return;
      if (Math.abs(audio.currentTime - seek.time) <= SEEK_TOLERANCE && !audio.seeking) {
        pending.current = null;
      } else if (!audio.seeking) {
        if (seek.tries >= SEEK_TRIES) pending.current = null;
        else {
          seek.tries += 1;
          audio.currentTime = seek.time;
        }
      }
      emit();
    };
    const loop = () => {
      emit();
      frame = requestAnimationFrame(loop);
    };
    const stopLoop = () => {
      cancelAnimationFrame(frame);
      setPlaying(false);
      emit();
    };
    audio.addEventListener("loadedmetadata", () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) setMediaDuration(audio.duration);
      // iOS resets the speed when a file loads.
      audio.playbackRate = rateRef.current;
      setStatus("ready");
      applySeek();
    });
    for (const name of ["canplay", "playing", "seeked"]) audio.addEventListener(name, applySeek);
    // Frames stop with the screen off; this keeps the highlights on track then.
    audio.addEventListener("timeupdate", emit);
    audio.addEventListener("play", () => {
      setPlaying(true);
      cancelAnimationFrame(frame);
      loop();
    });
    audio.addEventListener("pause", stopLoop);
    audio.addEventListener("ended", () => {
      pending.current = null;
      reel.current = null;
      setReelIndex(null);
      stopLoop();
    });
    audio.addEventListener("error", () => {
      if (!cancelled && audio.src) {
        stopLoop();
        setStatus("error");
      }
    });

    void (async () => {
      const [blob, savedPeaks] = await Promise.all([
        loadLectureAudio(recordingId).catch(() => null),
        loadLecturePeaks(recordingId).catch(() => null),
      ]);
      if (cancelled) return;
      if (!blob) {
        pending.current = null;
        return setStatus("missing");
      }
      setPeaks(savedPeaks?.length ? savedPeaks : null);
      url = URL.createObjectURL(blob);
      audio.src = url;
      audio.load();
      // A time tapped while the file was opening. iOS may refuse this late play; the
      // position is kept, so one tap on play continues from there.
      if (wantPlay.current) audio.play().catch(() => undefined);
      wantPlay.current = false;
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      audioRef.current = null;
      pending.current = null;
      if (url) URL.revokeObjectURL(url);
    };
  }, [recordingId, reloadKey, emit]);

  const start = useCallback(() => {
    // play() must run inside the tap itself or iOS refuses it.
    audioRef.current?.play().catch((e: unknown) => {
      if (e instanceof DOMException && e.name === "NotSupportedError") {
        statusRef.current = "error";
        setStatusState("error");
      }
    });
  }, []);

  const seek = useCallback(
    (time: number) => {
      const audio = audioRef.current;
      if (statusRef.current === "missing" || statusRef.current === "error") return;
      if (!audio) return;
      const target = Math.max(0, Math.min(time, durationRef.current));
      pending.current = { time: target, tries: 0 };
      if (audio.readyState >= 1) {
        pending.current.tries = 1;
        audio.currentTime = target;
      }
      emit();
    },
    [emit],
  );
  const endReel = useCallback(() => {
    reel.current = null;
    setReelIndex(null);
  }, []);
  const moveTo = useCallback(
    (time: number) => {
      endReel();
      seek(time);
    },
    [endReel, seek],
  );
  const seekAndPlay = useCallback(
    (time: number) => {
      seek(time);
      if (statusRef.current === "ready" || statusRef.current === "loading") {
        if (audioRef.current?.src) start();
        else wantPlay.current = true;
      }
    },
    [seek, start],
  );
  const playFrom = useCallback(
    (time: number) => {
      endReel();
      seekAndPlay(time);
    },
    [endReel, seekAndPlay],
  );
  const playReel = useCallback(
    (ranges: PlayRange[], index: number) => {
      const range = ranges[index];
      if (!range) return;
      if (statusRef.current !== "missing" && statusRef.current !== "error") {
        reel.current = { ranges, index };
        setReelIndex(index);
      }
      seekAndPlay(range.start);
    },
    [seekAndPlay],
  );
  useEffect(() => {
    const step = (time: number) => {
      const now = reel.current;
      if (!now || pending.current || audioRef.current?.paused) return;
      if (time < now.ranges[now.index].end) return;
      const next = now.index + 1;
      if (next >= now.ranges.length) {
        endReel();
        audioRef.current?.pause();
        return;
      }
      reel.current = { ranges: now.ranges, index: next };
      setReelIndex(next);
      seek(now.ranges[next].start);
    };
    const current = listeners.current;
    current.add(step);
    return () => {
      current.delete(step);
    };
  }, [endReel, seek]);
  const toggle = useCallback(() => {
    const audio = audioRef.current;
    if (!audio?.src) return;
    if (audio.paused) start();
    else audio.pause();
  }, [start]);
  const nextRate = useCallback(() => {
    const next = RATES[(RATES.indexOf(rateRef.current) + 1) % RATES.length];
    rateRef.current = next;
    setRate(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  }, []);
  const attach = useCallback(
    async (file: File) => {
      await saveLectureAudio(recordingId, file);

      setMediaDuration(null);
      setReloadKey((k) => k + 1);
    },
    [recordingId],
  );
  const onTime = useCallback((listener: (time: number) => void) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  return useMemo(
    () => ({
      status,
      playing,
      rate,
      duration,
      peaks,
      getTime,
      onTime,
      playFrom,
      moveTo,
      toggle,
      nextRate,
      playReel,
      endReel,
      reelIndex,
      attach,
    }),
    [
      status,
      playing,
      rate,
      duration,
      peaks,
      getTime,
      onTime,
      playFrom,
      moveTo,
      toggle,
      nextRate,
      playReel,
      endReel,
      reelIndex,
      attach,
    ],
  );
}

const WAVE_BARS = 56;

/** Loudest sample in each of a fixed number of slots, drawn as one SVG path. */
function wavePath(peaks: number[]): string {
  const bars = Math.min(WAVE_BARS, peaks.length);
  const parts: string[] = [];
  for (let i = 0; i < bars; i += 1) {
    const from = Math.floor((i * peaks.length) / bars);
    const to = Math.max(from + 1, Math.floor(((i + 1) * peaks.length) / bars));
    let peak = 0;
    for (let j = from; j < to; j += 1) peak = Math.max(peak, peaks[j]);
    const height = Math.max(6, Math.min(1, peak) * 100);
    const x = ((i + 0.5) / bars) * 1000;
    parts.push(`M${x.toFixed(1)} ${(50 - height / 2).toFixed(1)}V${(50 + height / 2).toFixed(1)}`);
  }
  return parts.join("");
}

function SeekBar({
  player,
  marks,
}: {
  player: LecturePlayerApi;
  marks: { at: number; kind: "mine" | "professor" }[];
}) {
  const { duration, onTime, getTime, moveTo, peaks } = player;
  const barRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const clockRef = useRef<HTMLSpanElement>(null);
  const dragTime = useRef<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const path = useMemo(() => (peaks ? wavePath(peaks) : null), [peaks]);

  const paint = useCallback(
    (time: number) => {
      const ratio = duration > 0 ? Math.min(1, Math.max(0, time / duration)) : 0;
      const percent = `${(ratio * 100).toFixed(3)}%`;
      if (fillRef.current) fillRef.current.style.clipPath = `inset(0 calc(100% - ${percent}) 0 0)`;
      if (thumbRef.current) thumbRef.current.style.left = percent;
      if (clockRef.current) clockRef.current.textContent = formatClock(time);
      const bar = barRef.current;
      const second = String(Math.floor(time));
      if (bar && bar.getAttribute("aria-valuenow") !== second) {
        bar.setAttribute("aria-valuenow", second);
        bar.setAttribute("aria-valuetext", `${formatClock(time)} / ${formatClock(duration)}`);
      }
    },
    [duration],
  );
  useEffect(() => {
    paint(getTime());
    return onTime((time) => {
      if (dragTime.current === null) paint(time);
    });
  }, [getTime, onTime, paint]);

  const timeAt = (clientX: number) => {
    const box = barRef.current?.getBoundingClientRect();
    if (!box?.width) return 0;
    return Math.min(1, Math.max(0, (clientX - box.left) / box.width)) * duration;
  };
  const finish = (commit: boolean) => {
    const time = dragTime.current;
    if (time === null) return;
    dragTime.current = null;
    setDragging(false);
    if (commit) moveTo(time);
    else paint(getTime());
  };

  const layer = (className: string) =>
    path ? (
      <svg
        viewBox="0 0 1000 100"
        preserveAspectRatio="none"
        className={`h-full w-full ${className}`}
        aria-hidden="true"
      >
        <path d={path} stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
    ) : (
      <span
        className={`absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-current ${className}`}
      />
    );

  return (
    <div>
      <div
        ref={barRef}
        role="slider"
        tabIndex={0}
        aria-label="재생 위치"
        aria-valuemin={0}
        aria-valuemax={Math.floor(duration)}
        aria-valuenow={0}
        className="relative h-9 cursor-pointer touch-pan-y select-none rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          dragTime.current = timeAt(e.clientX);
          setDragging(true);
          paint(dragTime.current);
        }}
        onPointerMove={(e) => {
          if (dragTime.current === null) return;
          dragTime.current = timeAt(e.clientX);
          paint(dragTime.current);
        }}
        onPointerUp={() => finish(true)}
        onPointerCancel={() => finish(false)}
        onKeyDown={(e) => {
          const step = {
            ArrowLeft: -5,
            ArrowDown: -5,
            ArrowRight: 5,
            ArrowUp: 5,
            PageDown: -30,
            PageUp: 30,
          }[e.key];
          const target =
            e.key === "Home" ? 0 : e.key === "End" ? duration : step ? getTime() + step : null;
          if (target === null) return;
          e.preventDefault();
          moveTo(target);
        }}
      >
        <div className="absolute inset-0 text-line-strong">{layer("")}</div>
        <div ref={fillRef} className="absolute inset-0 text-accent">
          {layer("")}
        </div>
        {marks.map((mark) => (
          <span
            key={`${mark.kind}-${mark.at}`}
            aria-hidden
            className={`absolute bottom-0 h-2 w-0.5 -translate-x-1/2 rounded-full ${mark.kind === "mine" ? "bg-accent" : "bg-warn"}`}
            style={{ left: `${duration ? Math.min(100, (mark.at / duration) * 100) : 0}%` }}
          />
        ))}
        <div
          ref={thumbRef}
          aria-hidden
          className="pointer-events-none absolute inset-y-0 w-0 text-accent"
        >
          <span
            className={`absolute top-1/2 left-0 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-bg bg-accent transition-transform duration-150 ${dragging ? "scale-150" : ""}`}
          />
        </div>
      </div>
      <div className="flex justify-between text-xs tabular-nums text-fg-muted">
        <span ref={clockRef} className={dragging ? "font-semibold text-accent" : ""}>
          {formatClock(0)}
        </span>
        <span>{formatClock(duration)}</span>
      </div>
    </div>
  );
}

/** Offered where the audio is not on this device: the text still works without it. */
export function AttachAudio({ player }: { player: LecturePlayerApi }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const noticeId = useId();
  const [error, setError] = useState<string | null>(null);
  const [attaching, setAttaching] = useState(false);

  async function attach(file: File | undefined) {
    if (!file) return;
    setError(null);
    setAttaching(true);
    try {
      await player.attach(file);
    } catch {
      setError("파일을 저장하지 못했어요. 기기 저장 공간을 확인해 주세요.");
    } finally {
      setAttaching(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <p id={noticeId} role="status" className={`${plain.lead} mt-0! min-w-0 flex-1 basis-56`}>
        {error ??
          (player.status === "error"
            ? "이 녹음은 여기서 재생할 수 없어요. 다른 파일을 연결해 주세요."
            : "녹음은 올린 기기에만 있어요. 여기서는 글로 볼 수 있어요.")}
      </p>
      <button
        type="button"
        disabled={attaching}
        onClick={() => fileRef.current?.click()}
        aria-describedby={noticeId}
        className={plain.plainButton}
      >
        {attaching ? "연결하는 중" : "녹음 파일 연결"}
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="audio/*,.m4a,.mp3,.wav,.webm,.ogg,.aac,.flac"
        className="sr-only"
        tabIndex={-1}
        aria-label="녹음 파일 고르기"
        onChange={(e) => {
          void attach(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </div>
  );
}

const CONTROL = "h-11 min-w-11 rounded-[12px] px-1.5 active:bg-fg/5";

export function LecturePlayer({
  player,
  bookmarks,
  emphasis,
  slim = false,
  onMark,
  onUnmark,
}: {
  player: LecturePlayerApi;
  bookmarks: LectureBookmarkT[];
  emphasis: LectureNotes["emphasis"] | undefined;
  /** While reading on a phone the bar is one line; the rest returns when it plays. */
  slim?: boolean;
  /** Marks this moment, like the button while recording. */
  onMark: (time: number) => void;
  onUnmark: (time: number) => void;
}) {
  /** The mark just made, offered for undo for a few seconds. */
  const [fresh, setFresh] = useState<number | null>(null);
  useEffect(() => {
    if (fresh === null) return;
    const timer = setTimeout(() => setFresh(null), 5000);
    return () => clearTimeout(timer);
  }, [fresh]);
  const marks = useMemo(
    () => [
      ...[...new Set(bookmarks.map((b) => b.at))].map((at) => ({ at, kind: "mine" as const })),
      ...[...new Set((emphasis ?? []).map((e) => e.at))].map((at) => ({
        at,
        kind: "professor" as const,
      })),
    ],
    [bookmarks, emphasis],
  );
  return (
    <section
      aria-label="녹음 재생"
      className="flex flex-wrap items-center gap-x-3 rounded-[26px] bg-[var(--color-tile)] p-2.5 text-fg shadow-[0_0_0_1px_var(--color-rule),0_12px_32px_-14px_rgb(0_0_0/0.28)]"
    >
      <button
        type="button"
        onClick={player.toggle}
        disabled={player.status === "loading"}
        className="grid h-12 w-12 shrink-0 place-items-center rounded-[18px] bg-action text-on-action"
        aria-label={player.playing ? "일시정지" : "재생"}
      >
        {player.status === "loading" ? (
          <SoftLoader size={20} />
        ) : player.playing ? (
          <Pause size={20} fill="currentColor" strokeWidth={0} aria-hidden />
        ) : (
          <Play size={20} fill="currentColor" strokeWidth={0} className="ml-0.5" aria-hidden />
        )}
      </button>
      <div className="min-w-0 flex-1">
        <SeekBar player={player} marks={marks} />
      </div>
      <div
        className={`${slim && !player.playing ? "hidden sm:flex" : "flex"} w-full shrink-0 justify-between text-[14px] wght-600 tabular-nums sm:w-auto lg:w-full`}
      >
        <button
          type="button"
          onClick={() => player.moveTo(player.getTime() - 10)}
          className={CONTROL}
          aria-label="10초 뒤로"
        >
          -10초
        </button>
        <button
          type="button"
          onClick={() => player.moveTo(player.getTime() + 10)}
          className={CONTROL}
          aria-label="10초 앞으로"
        >
          +10초
        </button>
        <button
          type="button"
          onClick={player.nextRate}
          aria-label={`재생 속도 ${player.rate}배`}
          className={CONTROL}
        >
          {player.rate}배
        </button>
        <button
          type="button"
          onClick={() => {
            if (fresh !== null) {
              onUnmark(fresh);
              setFresh(null);
              return;
            }
            const at = Math.floor(player.getTime());
            onMark(at);
            setFresh(at);
          }}
          className={CONTROL}
        >
          {fresh === null ? "여기 표시" : "표시 취소"}
        </button>
      </div>
    </section>
  );
}
