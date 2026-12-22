"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  type LectureBookmarkT,
  RECORDER_BITS_PER_SECOND,
  type TranscriptSegmentT,
} from "@/lib/lecture-recording";
import { clearDraft, type LectureDraft, saveDraft } from "@/lib/lecture-store";

export type RecorderState = "idle" | "starting" | "recording" | "paused" | "stopped";

interface SpeechResult {
  isFinal: boolean;
  0: { transcript: string };
}
interface SpeechEvent {
  resultIndex: number;
  results: ArrayLike<SpeechResult>;
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SpeechEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}
type SpeechCtor = new () => SpeechRecognitionLike;

function speechCtor(): SpeechCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function liveTranscriptSupported(): boolean {
  return speechCtor() !== null;
}

/** webm/opus on Chromium and Firefox, mp4/aac on Safari. */
export function pickRecorderMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const options = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4;codecs=mp4a.40.2",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  return options.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
}

export interface FinishedRecording {
  blob: Blob;
  mimeType: string;
  durationSeconds: number;
  startedAt: string;
  bookmarks: LectureBookmarkT[];
  live: TranscriptSegmentT[];
  /** Loudness sampled every PEAK_INTERVAL_MS; lets the player skip decoding long audio. */
  peaks: number[];
  /** Seconds the phone kept the microphone from us (a call, a locked screen). */
  mutedSeconds: number;
}

export const PEAK_INTERVAL_MS = 250;
const SAVE_EVERY_MS = 10_000;

/**
 * Lecture recorder: MediaRecorder + crash-safe drafts + screen wake lock +
 * optional free live transcript (Web Speech API).
 *
 * Chunks from one MediaRecorder concatenate into a valid file, so a draft saved
 * mid-lecture is playable and uploadable as-is.
 */
export function useLectureRecorder(courseId: string) {
  const [state, setState] = useState<RecorderState>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [interrupted, setInterrupted] = useState(false);
  /** Set when the microphone went away for good and the browser ended the recording itself. */
  const [cutOff, setCutOff] = useState<FinishedRecording | null>(null);
  const lastElapsedRef = useRef(0);
  const [bookmarks, setBookmarks] = useState<LectureBookmarkT[]>([]);
  const [liveLines, setLiveLines] = useState<TranscriptSegmentT[]>([]);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const mimeRef = useRef("");
  const startedAtRef = useRef("");
  const baseElapsedRef = useRef(0);
  const segmentStartRef = useRef(0);
  const bookmarksRef = useRef<LectureBookmarkT[]>([]);
  const liveRef = useRef<TranscriptSegmentT[]>([]);
  const peaksRef = useRef<number[]>([]);
  const peakMaxRef = useRef(0);
  const levelRef = useRef(0);
  const mutedRef = useRef<{ total: number; since: number | null }>({ total: 0, since: null });
  const speechRef = useRef<SpeechRecognitionLike | null>(null);
  const liveWantedRef = useRef(false);
  const wakeLockRef = useRef<{ release(): Promise<void> } | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const saveRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const resolveStopRef = useRef<((r: FinishedRecording) => void) | null>(null);
  const savedChunksRef = useRef(0);
  // Serializes draft writes so a late save cannot resurrect a cleared draft.
  const saveChainRef = useRef<Promise<unknown>>(Promise.resolve());

  const now = useCallback(() => {
    const running = recorderRef.current?.state === "recording";
    return (
      baseElapsedRef.current + (running ? (performance.now() - segmentStartRef.current) / 1000 : 0)
    );
  }, []);

  const closeMutedGap = useCallback(() => {
    const muted = mutedRef.current;
    if (muted.since === null) return;
    muted.total += Math.max(0, now() - muted.since);
    muted.since = null;
  }, [now]);

  const persist = useCallback(() => {
    if (!startedAtRef.current) return saveChainRef.current;
    const draft: LectureDraft = {
      courseId,
      startedAt: startedAtRef.current,
      mimeType: mimeRef.current,
      chunks: [...chunksRef.current],
      elapsedSeconds: Math.floor(now()),
      bookmarks: bookmarksRef.current,
      live: liveRef.current,
      peaks: peaksRef.current,
    };
    saveChainRef.current = saveChainRef.current
      .then(() => saveDraft(draft, savedChunksRef.current))
      .then((count) => {
        savedChunksRef.current = count;
      })
      .catch(() => undefined);
    return saveChainRef.current;
  }, [courseId, now]);

  const acquireWakeLock = useCallback(async () => {
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request(type: "screen"): Promise<{ release(): Promise<void> }> };
      };
      wakeLockRef.current = (await nav.wakeLock?.request("screen")) ?? null;
    } catch {
      wakeLockRef.current = null;
    }
  }, []);

  const startLive = useCallback(() => {
    const Ctor = speechCtor();
    if (!Ctor || !liveWantedRef.current) return;
    const recognition = new Ctor();
    recognition.lang = "ko-KR";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = (event) => {
      let pending = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const text = result[0].transcript.trim();
        if (!text) continue;
        if (result.isFinal) {
          // Final results arrive a few seconds after speech; back-date slightly.
          const line = { start: Math.max(0, Math.floor(now() - 4)), text: text.slice(0, 2000) };
          liveRef.current = [...liveRef.current, line];
          setLiveLines(liveRef.current);
        } else {
          pending += `${text} `;
        }
      }
      setInterim(pending.trim());
    };
    recognition.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed")
        liveWantedRef.current = false;
    };
    // Browsers end continuous recognition after silence or a time limit; restart while recording.
    recognition.onend = () => {
      setInterim("");
      if (liveWantedRef.current && recorderRef.current?.state === "recording") {
        try {
          recognition.start();
        } catch {
          /* already started */
        }
      }
    };
    speechRef.current = recognition;
    try {
      recognition.start();
    } catch {
      speechRef.current = null;
    }
  }, [now]);

  const stopLive = useCallback(() => {
    const recognition = speechRef.current;
    speechRef.current = null;
    if (recognition) {
      recognition.onend = null;
      recognition.onresult = null;
      recognition.onerror = null;
      try {
        recognition.stop();
      } catch {
        /* not running */
      }
    }
    setInterim("");
  }, []);

  const meter = useCallback(
    (stream: MediaStream) => {
      try {
        const ctx = new AudioContext();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        ctx.createMediaStreamSource(stream).connect(analyser);
        const data = new Uint8Array(analyser.fftSize);
        audioCtxRef.current = ctx;
        let lastPeakAt = performance.now();
        const loop = () => {
          analyser.getByteTimeDomainData(data);
          let peak = 0;
          for (const v of data) peak = Math.max(peak, Math.abs(v - 128));
          const value = Math.min(1, peak / 64);
          levelRef.current = value;
          if (recorderRef.current?.state === "recording") {
            peakMaxRef.current = Math.max(peakMaxRef.current, value);
            if (performance.now() - lastPeakAt >= PEAK_INTERVAL_MS) {
              const loudness = Math.round(peakMaxRef.current * 100) / 100;
              // Keep peaks on time: frames run a little late (repeat the value), and nothing is
              // measured while the page is hidden (leave that stretch flat).
              const filler = performance.now() - lastPeakAt > 1000 ? 0 : loudness;
              const due = Math.floor((now() * 1000) / PEAK_INTERVAL_MS) - 1;
              while (peaksRef.current.length < due) peaksRef.current.push(filler);
              peaksRef.current.push(loudness);
              peakMaxRef.current = 0;
              lastPeakAt = performance.now();
            }
          }
          rafRef.current = requestAnimationFrame(loop);
        };
        loop();
      } catch {
        /* the meter is decorative */
      }
    },
    [now],
  );

  const cleanup = useCallback(() => {
    stopLive();
    if (tickRef.current) clearInterval(tickRef.current);
    if (saveRef.current) clearInterval(saveRef.current);
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    tickRef.current = null;
    saveRef.current = null;
    rafRef.current = null;
    audioCtxRef.current?.close().catch(() => undefined);
    audioCtxRef.current = null;
    for (const track of streamRef.current?.getTracks() ?? []) track.stop();
    streamRef.current = null;
    wakeLockRef.current?.release().catch(() => undefined);
    wakeLockRef.current = null;
    levelRef.current = 0;
    setInterrupted(false);
  }, [stopLive]);

  const start = useCallback(
    async (opts: { live: boolean }) => {
      setError(null);
      if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setError("이 브라우저는 녹음을 지원하지 않아요. 최신 Chrome·Safari·Edge에서 열어 주세요.");
        return;
      }
      setState("starting");
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
          },
        });
        streamRef.current = stream;
        // A phone call or another app can take the microphone away mid-class.
        const track = stream.getAudioTracks()[0];
        if (track) {
          track.onmute = () => {
            mutedRef.current.since ??= now();
            setInterrupted(true);
          };
          track.onunmute = () => {
            closeMutedGap();
            setInterrupted(false);
          };
        }
        const mimeType = pickRecorderMime();
        const recorder = new MediaRecorder(stream, {
          ...(mimeType ? { mimeType } : {}),
          audioBitsPerSecond: RECORDER_BITS_PER_SECOND,
        });
        mimeRef.current = recorder.mimeType || mimeType || "audio/webm";
        chunksRef.current = [];
        savedChunksRef.current = 0;
        bookmarksRef.current = [];
        liveRef.current = [];
        peaksRef.current = [];
        mutedRef.current = { total: 0, since: null };
        setBookmarks([]);
        setLiveLines([]);
        baseElapsedRef.current = 0;
        lastElapsedRef.current = 0;
        setCutOff(null);
        startedAtRef.current = new Date().toISOString();
        recorder.ondataavailable = (event) => {
          if (event.data.size > 0) chunksRef.current.push(event.data);
        };
        recorder.onstop = () => {
          const unasked = !resolveStopRef.current;
          // The recorder is already inactive here, so take the last time the clock showed.
          if (unasked)
            baseElapsedRef.current = Math.max(baseElapsedRef.current, lastElapsedRef.current);
          closeMutedGap();
          const durationSeconds = Math.max(1, Math.round(baseElapsedRef.current));
          const blob = new Blob(chunksRef.current, { type: mimeRef.current });
          const finished: FinishedRecording = {
            blob,
            mimeType: mimeRef.current,
            durationSeconds,
            startedAt: startedAtRef.current,
            bookmarks: bookmarksRef.current,
            live: liveRef.current,
            peaks: peaksRef.current,
            mutedSeconds: Math.round(mutedRef.current.total),
          };
          void persist();
          resolveStopRef.current?.(finished);
          resolveStopRef.current = null;
          if (unasked) {
            liveWantedRef.current = false;
            cleanup();
            setElapsed(baseElapsedRef.current);
            setState("stopped");
            setCutOff(finished);
          }
        };
        recorderRef.current = recorder;
        recorder.start(5000);
        segmentStartRef.current = performance.now();
        setState("recording");
        meter(stream);
        await acquireWakeLock();
        liveWantedRef.current = opts.live;
        startLive();
        tickRef.current = setInterval(() => {
          if (recorderRef.current?.state === "recording") lastElapsedRef.current = now();
          setElapsed(now());
        }, 500);
        saveRef.current = setInterval(() => void persist(), SAVE_EVERY_MS);
      } catch (e) {
        cleanup();
        recorderRef.current = null;
        startedAtRef.current = "";
        setState("idle");
        const name = e instanceof DOMException ? e.name : "";
        setError(
          name === "NotAllowedError"
            ? "마이크 권한이 꺼져 있어요. 주소창의 자물쇠 아이콘에서 마이크를 허용해 주세요."
            : "녹음을 시작하지 못했어요. 다른 앱이 마이크를 쓰고 있는지 확인해 주세요.",
        );
      }
    },
    [acquireWakeLock, cleanup, closeMutedGap, meter, now, persist, startLive],
  );

  const pause = useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder?.state !== "recording") return;
    baseElapsedRef.current = now();
    recorder.pause();
    stopLive();
    setState("paused");
    void persist();
  }, [now, persist, stopLive]);

  const resume = useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder?.state !== "paused") return;
    recorder.resume();
    segmentStartRef.current = performance.now();
    setState("recording");
    startLive();
  }, [startLive]);

  const stop = useCallback((): Promise<FinishedRecording | null> => {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === "inactive") return Promise.resolve(null);
    baseElapsedRef.current = now();
    liveWantedRef.current = false;
    const done = new Promise<FinishedRecording>((resolve) => {
      resolveStopRef.current = resolve;
    });
    recorder.stop();
    cleanup();
    setState("stopped");
    setElapsed(baseElapsedRef.current);
    return done;
  }, [cleanup, now]);

  const mark = useCallback(
    (kind: LectureBookmarkT["kind"], note = "") => {
      const at = Math.floor(now());
      const next = [...bookmarksRef.current, { at, kind, note: note.slice(0, 300) }].slice(-200);
      bookmarksRef.current = next;
      setBookmarks(next);
      void persist();
    },
    [now, persist],
  );

  const reset = useCallback(async () => {
    cleanup();
    recorderRef.current = null;
    chunksRef.current = [];
    startedAtRef.current = "";
    await saveChainRef.current;
    savedChunksRef.current = 0;
    setState("idle");
    setCutOff(null);
    setElapsed(0);
    setBookmarks([]);
    setLiveLines([]);
    await clearDraft(courseId).catch(() => undefined);
  }, [cleanup, courseId]);

  // Re-acquire the wake lock when the tab comes back; browsers drop it on hide.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible" && recorderRef.current?.state === "recording") {
        void acquireWakeLock();
      } else if (document.visibilityState === "hidden") {
        void persist();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [acquireWakeLock, persist]);

  // Warn before closing the tab mid-lecture (the draft is still saved).
  useEffect(() => {
    if (state !== "recording" && state !== "paused") return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      void persist();
      event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [persist, state]);

  useEffect(() => cleanup, [cleanup]);

  // Read by the canvas every frame, so the page does not re-render with the sound.
  const getLevel = useCallback(() => levelRef.current, []);
  const getPeaks = useCallback((): readonly number[] => peaksRef.current, []);

  return {
    state,
    elapsed,
    interrupted,
    cutOff,
    getLevel,
    getPeaks,
    bookmarks,
    liveLines,
    interim,
    error,
    start,
    pause,
    resume,
    stop,
    mark,
    reset,
  };
}
