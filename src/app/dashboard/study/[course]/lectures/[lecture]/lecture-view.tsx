"use client";

import { FileAudio, Pause, Play, RotateCcw, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LectureRecordingView } from "@/lib/data/lecture-recordings";
import { formatClock, type LectureNotes, MAX_LINKED_MATERIALS } from "@/lib/lecture-recording";
import {
  deleteLectureAudio,
  loadLectureAudio,
  loadLecturePeaks,
  saveLectureAudio,
} from "@/lib/lecture-store";

type WaveSurferT = import("wavesurfer.js").default;

const POLL_MS = 4000;
const DECODE_LIMIT_SECONDS = 40 * 60;

const REASON_LABEL: Record<LectureNotes["emphasis"][number]["reason"], string> = {
  exam: "시험 언급",
  explicit: "강조",
  repeated: "반복",
  bookmark: "내가 표시",
};

const COVERAGE_LABEL: Record<LectureNotes["sections"][number]["coverage"], string> = {
  "in-material": "자료에 있음",
  partly: "일부만 자료에 있음",
  "not-in-material": "자료에 없음",
};

function TimeChip({ at, onSeek }: { at: number; onSeek: (t: number) => void }) {
  return (
    <button
      type="button"
      onClick={() => onSeek(at)}
      className="inline-flex min-h-8 shrink-0 items-center self-start rounded-md bg-surface-strong px-2 font-mono text-xs tabular-nums text-accent hover:bg-accent-soft"
      aria-label={`${formatClock(at)}부터 듣기`}
    >
      {formatClock(at)}
    </button>
  );
}

function usePlayer(recording: LectureRecordingView) {
  const containerRef = useRef<HTMLDivElement>(null);
  const wsRef = useRef<WaveSurferT | null>(null);
  const [hasAudio, setHasAudio] = useState<boolean | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [rate, setRate] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reloadKey re-runs the loader after a file is attached.
  useEffect(() => {
    let cancelled = false;
    let url: string | null = null;
    let ws: WaveSurferT | null = null;
    (async () => {
      const blob = await loadLectureAudio(recording.id).catch(() => null);
      if (cancelled) return;
      setHasAudio(Boolean(blob));
      if (!blob || !containerRef.current) return;
      const [{ default: WaveSurfer }, { default: Regions }, savedPeaks] = await Promise.all([
        import("wavesurfer.js"),
        import("wavesurfer.js/dist/plugins/regions.esm.js"),
        loadLecturePeaks(recording.id).catch(() => null),
      ]);
      if (cancelled || !containerRef.current) return;
      url = URL.createObjectURL(blob);
      const media = new Audio();
      media.preload = "metadata";
      media.src = url;
      const duration = recording.durationSeconds;
      // Decoding a long lecture costs hundreds of MB on phones; use recorded loudness instead.
      const peaks = savedPeaks?.length
        ? [savedPeaks]
        : duration > DECODE_LIMIT_SECONDS
          ? [Array.from({ length: 600 }, () => 0.25)]
          : undefined;
      const styles = getComputedStyle(document.documentElement);
      ws = WaveSurfer.create({
        container: containerRef.current,
        media,
        height: 56,
        barWidth: 2,
        barGap: 1,
        barRadius: 1,
        cursorWidth: 2,
        waveColor: styles.getPropertyValue("--color-line-strong").trim() || "#d8d6d2",
        progressColor: styles.getPropertyValue("--color-accent").trim() || "#1d4ed8",
        cursorColor: styles.getPropertyValue("--color-accent-strong").trim() || "#1e40af",
        ...(peaks ? { peaks, duration } : {}),
      });
      const regions = ws.registerPlugin(Regions.create());
      ws.on("ready", () => {
        for (const mark of recording.bookmarks) {
          regions.addRegion({
            start: mark.at,
            color: "rgba(29, 78, 216, 0.55)",
            drag: false,
            resize: false,
          });
        }
        for (const item of recording.notes?.emphasis ?? []) {
          regions.addRegion({
            start: item.at,
            color: "rgba(180, 83, 9, 0.6)",
            drag: false,
            resize: false,
          });
        }
      });
      ws.on("timeupdate", (t) => setTime(t));
      ws.on("play", () => setPlaying(true));
      ws.on("pause", () => setPlaying(false));
      wsRef.current = ws;
    })();
    return () => {
      cancelled = true;
      ws?.destroy();
      wsRef.current = null;
      if (url) URL.revokeObjectURL(url);
    };
  }, [recording.id, recording.durationSeconds, recording.bookmarks, recording.notes, reloadKey]);

  const seek = useCallback((t: number) => {
    const ws = wsRef.current;
    if (!ws) return;
    ws.setTime(Math.max(0, t - 1));
    void ws.play();
  }, []);
  const toggle = useCallback(() => void wsRef.current?.playPause(), []);
  const skip = useCallback((delta: number) => {
    const ws = wsRef.current;
    if (ws) ws.setTime(Math.max(0, ws.getCurrentTime() + delta));
  }, []);
  const changeRate = useCallback(() => {
    const next = rate >= 2 ? 1 : rate + 0.25;
    setRate(next);
    wsRef.current?.setPlaybackRate(next, true);
  }, [rate]);
  const attach = useCallback(
    async (file: File) => {
      await saveLectureAudio(recording.id, file);
      setReloadKey((k) => k + 1);
    },
    [recording.id],
  );

  return { containerRef, hasAudio, playing, time, rate, seek, toggle, skip, changeRate, attach };
}

export function LectureView({
  courseId,
  initial,
  materials,
  notice,
}: {
  courseId: string;
  initial: LectureRecordingView;
  materials: { id: string; title: string }[];
  notice: "retry" | null;
}) {
  const router = useRouter();
  const [recording, setRecording] = useState(initial);
  const [tab, setTab] = useState<"notes" | "transcript">("notes");
  const [query, setQuery] = useState("");
  const [follow, setFollow] = useState(true);
  const [linked, setLinked] = useState<string[]>(initial.linkedMaterialIds);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(
    notice === "retry"
      ? "녹음은 저장됐지만 정리를 시작하지 못했어요. 아래에서 다시 시도해 주세요."
      : null,
  );
  const player = usePlayer(recording);
  const fileRef = useRef<HTMLInputElement>(null);
  const activeRef = useRef<HTMLLIElement>(null);

  const processing = recording.status === "processing" || recording.status === "uploading";

  useEffect(() => {
    if (!processing) return;
    const timer = setInterval(async () => {
      const res = await fetch(`/api/lectures/${recording.id}`, { cache: "no-store" })
        .then((r) => r.json())
        .catch(() => null);
      if (res?.ok) {
        setRecording(res.recording);
        setLinked(res.recording.linkedMaterialIds);
      }
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [processing, recording.id]);

  const activeIndex = useMemo(() => {
    let index = -1;
    for (const [i, seg] of recording.transcript.entries()) {
      if (seg.start <= player.time + 0.5) index = i;
      else break;
    }
    return index;
  }, [player.time, recording.transcript]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll whenever the active line changes.
  useEffect(() => {
    if (follow && player.playing && !query) {
      activeRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [activeIndex, follow, player.playing, query]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return recording.transcript
      .map((seg, i) => ({ seg, i }))
      .filter(({ seg }) => !q || seg.text.toLowerCase().includes(q));
  }, [query, recording.transcript]);

  async function rerun(withLinks: boolean) {
    setBusy(true);
    setMessage(null);
    try {
      if (withLinks) {
        const patched = await fetch(`/api/lectures/${recording.id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ linkedMaterialIds: linked }),
        }).then((r) => r.json());
        if (!patched.ok) throw new Error(patched.error);
      }
      const res = await fetch(`/api/lectures/${recording.id}/process`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reorganize: withLinks }),
      }).then((r) => r.json());
      if (!res.ok) throw new Error(res.error ?? "다시 정리하지 못했어요.");
      setRecording((prev) => ({
        ...prev,
        status: "processing",
        stage: prev.transcript.length ? "organizing" : "transcribing",
        errorMessage: null,
      }));
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "다시 정리하지 못했어요.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (
      !window.confirm("이 녹음과 받아쓰기, 정리를 모두 지울까요? 이 기기의 녹음 파일도 지워져요.")
    )
      return;
    setBusy(true);
    const res = await fetch(`/api/lectures/${recording.id}`, { method: "DELETE" }).then((r) =>
      r.json(),
    );
    if (res.ok) {
      await deleteLectureAudio(recording.id).catch(() => undefined);
      router.push(`/dashboard/study/${courseId}/lectures`);
      router.refresh();
    } else {
      setBusy(false);
      setMessage(res.error);
    }
  }

  const notes = recording.notes;
  const materialTitle = (key: string) => notes?.materials.find((m) => m.key === key);

  return (
    <div>
      <header className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold text-fg sm:text-2xl">{recording.title}</h1>
          <p className="mt-1 text-sm text-fg-muted">
            {new Date(recording.recordedAt).toLocaleDateString("ko-KR", {
              month: "long",
              day: "numeric",
              weekday: "short",
              timeZone: "Asia/Seoul",
            })}{" "}
            · {formatClock(recording.durationSeconds)}
          </p>
        </div>
        <button
          type="button"
          onClick={remove}
          disabled={busy}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm text-fg-muted hover:bg-surface hover:text-urgent"
        >
          <Trash2 size={16} aria-hidden /> 지우기
        </button>
      </header>

      <section
        aria-label="녹음 재생"
        className="sticky top-0 z-10 mt-4 rounded-xl border border-line bg-bg p-3 sm:p-4"
      >
        {player.hasAudio === false ? (
          <div className="flex flex-wrap items-center gap-3 text-sm text-fg-muted">
            <FileAudio size={18} aria-hidden />
            <span className="mr-auto">
              이 기기에는 녹음 파일이 없어요. 받아쓰기와 정리는 그대로 볼 수 있어요.
            </span>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="min-h-11 rounded-lg border border-line-strong px-3 font-medium text-fg hover:bg-surface"
            >
              녹음 파일 연결
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="audio/*,.m4a,.mp3,.wav,.webm,.ogg,.aac,.flac"
              className="sr-only"
              tabIndex={-1}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void player.attach(file);
                e.target.value = "";
              }}
            />
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={player.toggle}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent"
              aria-label={player.playing ? "일시정지" : "재생"}
            >
              {player.playing ? <Pause size={18} aria-hidden /> : <Play size={18} aria-hidden />}
            </button>
            <div className="min-w-0 flex-1">
              <div ref={player.containerRef} className="w-full" />
              <div className="mt-1 flex items-center justify-between text-xs text-fg-muted">
                <span className="font-mono tabular-nums">
                  {formatClock(player.time)} / {formatClock(recording.durationSeconds)}
                </span>
                <span className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => player.skip(-10)}
                    className="min-h-8 rounded px-2 hover:bg-surface"
                    aria-label="10초 뒤로"
                  >
                    <RotateCcw size={14} aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => player.skip(10)}
                    className="min-h-8 rounded px-2 hover:bg-surface"
                  >
                    +10초
                  </button>
                  <button
                    type="button"
                    onClick={player.changeRate}
                    className="min-h-8 rounded px-2 font-mono hover:bg-surface"
                  >
                    {player.rate.toFixed(2).replace(/0$/, "")}x
                  </button>
                </span>
              </div>
            </div>
          </div>
        )}
      </section>

      {processing ? (
        <div
          className="mt-4 rounded-xl border-l-[3px] border-accent bg-accent-soft px-4 py-3 text-sm text-fg"
          role="status"
        >
          {recording.stage === "organizing"
            ? "받아쓰기 완료. 요약과 강의자료 연결을 정리하는 중이에요."
            : "받아쓰는 중이에요. 75분 강의는 보통 2~3분 걸려요. 이 화면을 나가도 계속 진행돼요."}
        </div>
      ) : null}
      {recording.errorMessage || message ? (
        <div
          className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border-l-[3px] border-urgent bg-urgent-soft px-4 py-3 text-sm text-fg"
          role="alert"
        >
          <span className="mr-auto">{message ?? recording.errorMessage}</span>
          {!processing ? (
            <button
              type="button"
              onClick={() => rerun(false)}
              disabled={busy}
              className="min-h-11 rounded-lg px-3 font-semibold text-accent"
            >
              다시 시도
            </button>
          ) : null}
        </div>
      ) : null}

      <div
        className="mt-5 flex gap-1 border-b border-line lg:hidden"
        role="tablist"
        aria-label="보기 전환"
      >
        {(["notes", "transcript"] as const).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className="min-h-11 border-b-2 border-transparent px-3 text-sm text-fg-muted aria-selected:border-accent aria-selected:font-semibold aria-selected:text-fg"
          >
            {key === "notes"
              ? "정리"
              : `받아쓰기 ${recording.transcript.length ? recording.transcript.length : ""}`}
          </button>
        ))}
      </div>

      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className={tab === "notes" ? "space-y-6" : "hidden space-y-6 lg:block"}>
          {notes ? (
            <>
              <section aria-labelledby="sum-title">
                <h2 id="sum-title" className="text-base font-semibold text-fg">
                  핵심 요약
                </h2>
                <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-fg">
                  {notes.summary.map((line) => (
                    <li key={line} className="border-l-2 border-line-strong pl-3">
                      {line}
                    </li>
                  ))}
                </ul>
              </section>

              {notes.emphasis.length ? (
                <section aria-labelledby="emph-title">
                  <h2 id="emph-title" className="text-base font-semibold text-fg">
                    교수님 강조 포인트{" "}
                    <span className="text-fg-muted">{notes.emphasis.length}</span>
                  </h2>
                  <ul className="mt-2 divide-y divide-line rounded-xl border border-line bg-bg">
                    {notes.emphasis.map((item) => (
                      <li key={`${item.at}-${item.point}`} className="flex gap-3 px-3 py-3">
                        <TimeChip at={item.at} onSeek={player.seek} />
                        <div className="min-w-0 text-sm">
                          <p className="font-medium text-fg">{item.point}</p>
                          <p className="mt-1 text-fg-muted">“{item.quote}”</p>
                          <span className="mt-1.5 inline-block rounded bg-warn-soft px-1.5 py-0.5 text-xs text-warn">
                            {REASON_LABEL[item.reason]}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {notes.beyondMaterial.length ? (
                <section aria-labelledby="beyond-title">
                  <h2 id="beyond-title" className="text-base font-semibold text-fg">
                    강의자료에 없는 내용
                  </h2>
                  <p className="mt-0.5 text-xs text-fg-muted">
                    수업에서만 나온 설명과 예시예요. 필기에 옮겨 두세요.
                  </p>
                  <ul className="mt-2 space-y-2">
                    {notes.beyondMaterial.map((item) => (
                      <li
                        key={`${item.at}-${item.point}`}
                        className="flex gap-3 rounded-xl border border-line bg-bg px-3 py-3 text-sm"
                      >
                        <TimeChip at={item.at} onSeek={player.seek} />
                        <div className="min-w-0">
                          <p className="text-fg">{item.point}</p>
                          <p className="mt-1 text-fg-muted">“{item.quote}”</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {notes.sections.length ? (
                <section aria-labelledby="flow-title">
                  <h2 id="flow-title" className="text-base font-semibold text-fg">
                    강의 흐름과 자료 연결
                  </h2>
                  <ol className="mt-2 space-y-3">
                    {notes.sections.map((section) => (
                      <li
                        key={`${section.start}-${section.title}`}
                        className="rounded-xl border border-line bg-bg p-3"
                      >
                        <div className="flex items-center gap-2">
                          <TimeChip at={section.start} onSeek={player.seek} />
                          <h3 className="min-w-0 flex-1 text-sm font-semibold text-fg">
                            {section.title}
                          </h3>
                        </div>
                        <p className="mt-2 text-sm leading-relaxed text-fg">{section.summary}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                          <span
                            className={
                              section.coverage === "not-in-material"
                                ? "rounded bg-warn-soft px-1.5 py-0.5 text-warn"
                                : "rounded bg-surface-strong px-1.5 py-0.5 text-fg-muted"
                            }
                          >
                            {COVERAGE_LABEL[section.coverage]}
                          </span>
                          {section.materialRefs.map((ref) => {
                            const material = materialTitle(ref.material);
                            if (!material) return null;
                            return (
                              <Link
                                key={`${ref.material}-${ref.page}`}
                                href={`/dashboard/study/${courseId}/${material.id}`}
                                className="rounded px-1.5 py-0.5 text-accent underline-offset-2 hover:underline"
                              >
                                {material.title} p.{ref.page}
                              </Link>
                            );
                          })}
                        </div>
                      </li>
                    ))}
                  </ol>
                </section>
              ) : null}

              {notes.keyConcepts.length ? (
                <section aria-labelledby="concept-title">
                  <h2 id="concept-title" className="text-base font-semibold text-fg">
                    핵심 개념
                  </h2>
                  <dl className="mt-2 divide-y divide-line rounded-xl border border-line bg-bg">
                    {notes.keyConcepts.map((concept) => (
                      <div key={concept.term} className="flex gap-3 px-3 py-2.5 text-sm">
                        <TimeChip at={concept.at} onSeek={player.seek} />
                        <div className="min-w-0">
                          <dt className="font-semibold text-fg">{concept.term}</dt>
                          <dd className="mt-0.5 text-fg-muted">{concept.explanation}</dd>
                        </div>
                      </div>
                    ))}
                  </dl>
                </section>
              ) : null}

              {notes.reviewQuestions.length ? (
                <section aria-labelledby="q-title">
                  <h2 id="q-title" className="text-base font-semibold text-fg">
                    복습 질문
                  </h2>
                  <ul className="mt-2 space-y-1.5 text-sm text-fg">
                    {notes.reviewQuestions.map((q) => (
                      <li key={q.question} className="flex items-start gap-2">
                        <TimeChip at={q.at} onSeek={player.seek} />
                        <span className="pt-1">{q.question}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              <p className="text-xs text-fg-subtle">
                AI가 받아쓰기를 바탕으로 정리했어요. 시각을 눌러 원래 강의를 확인해 주세요.
                {notes.droppedItems
                  ? ` 근거를 확인하지 못한 ${notes.droppedItems}개 항목은 뺐어요.`
                  : ""}
              </p>
            </>
          ) : !processing ? (
            <p className="text-sm text-fg-muted">아직 정리된 내용이 없어요.</p>
          ) : null}

          {materials.length && !processing && recording.transcript.length ? (
            <section
              aria-labelledby="link-title"
              className="rounded-xl border border-line bg-surface p-3"
            >
              <h2 id="link-title" className="text-sm font-semibold text-fg">
                연결할 강의자료
              </h2>
              <p className="mt-0.5 text-xs text-fg-muted">
                고르지 않으면 내용이 비슷한 자료를 자동으로 골라요. 다시 정리해도 받아쓰기 시간은
                차감되지 않아요.
              </p>
              <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto">
                {materials.map((m) => (
                  <li key={m.id}>
                    <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm text-fg">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-[var(--color-accent)]"
                        checked={linked.includes(m.id)}
                        disabled={!linked.includes(m.id) && linked.length >= MAX_LINKED_MATERIALS}
                        onChange={(e) =>
                          setLinked((prev) =>
                            e.target.checked ? [...prev, m.id] : prev.filter((id) => id !== m.id),
                          )
                        }
                      />
                      <span className="truncate">{m.title}</span>
                    </label>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => rerun(true)}
                disabled={busy}
                className="mt-2 min-h-11 rounded-lg border border-accent px-3 text-sm font-semibold text-accent hover:bg-accent-soft disabled:opacity-60"
              >
                이 자료로 다시 정리
              </button>
            </section>
          ) : null}
        </div>

        <section
          aria-labelledby="tr-title"
          className={tab === "transcript" ? "block" : "hidden lg:block"}
        >
          <div className="flex items-center gap-2">
            <h2 id="tr-title" className="text-base font-semibold text-fg">
              받아쓰기
            </h2>
            <label className="ml-auto flex items-center gap-1.5 text-xs text-fg-muted">
              <input
                type="checkbox"
                className="accent-[var(--color-accent)]"
                checked={follow}
                onChange={(e) => setFollow(e.target.checked)}
              />
              재생 위치 따라가기
            </label>
          </div>
          <div className="relative mt-2">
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
              className="min-h-11 w-full rounded-lg border border-line-strong bg-bg pr-3 pl-9 text-sm focus:border-accent focus:outline-none"
            />
          </div>
          {recording.transcript.length ? (
            <ol className="mt-2 max-h-[70vh] space-y-0.5 overflow-y-auto rounded-xl border border-line bg-bg p-2">
              {filtered.map(({ seg, i }) => (
                <li key={`${seg.start}-${i}`} ref={i === activeIndex ? activeRef : undefined}>
                  <button
                    type="button"
                    onClick={() => player.seek(seg.start + 1)}
                    className={
                      i === activeIndex
                        ? "flex w-full gap-3 rounded-lg bg-highlight px-2 py-1.5 text-left text-sm text-fg"
                        : "flex w-full gap-3 rounded-lg px-2 py-1.5 text-left text-sm text-fg hover:bg-surface"
                    }
                  >
                    <span className="w-12 shrink-0 pt-0.5 font-mono text-xs tabular-nums text-fg-subtle">
                      {formatClock(seg.start)}
                    </span>
                    <span className="min-w-0 leading-relaxed">{seg.text}</span>
                  </button>
                </li>
              ))}
              {filtered.length === 0 ? (
                <li className="px-2 py-3 text-sm text-fg-muted">찾는 말이 없어요.</li>
              ) : null}
            </ol>
          ) : (
            <p className="mt-3 text-sm text-fg-muted">
              {processing ? "받아쓰는 중이에요." : "받아쓰기가 없어요."}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
