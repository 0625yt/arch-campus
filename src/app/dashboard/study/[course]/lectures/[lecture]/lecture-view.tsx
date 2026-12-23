"use client";

import { Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { lectureSteps } from "@/components/lecture-upload-status";
import { StepRail } from "@/components/step-rail";
import { clientErrorMessage } from "@/lib/client-error";
import type { LectureRecordingView } from "@/lib/data/lecture-recordings";
import { buildHighlights, spokenLength } from "@/lib/lecture-highlights";
import { formatClock, MAX_LINKED_MATERIALS } from "@/lib/lecture-recording";
import { deleteLectureAudio } from "@/lib/lecture-store";
import { LectureHighlightsCard } from "./lecture-highlights-card";
import { LecturePlayer, useLecturePlayer } from "./lecture-player";
import { LectureRecall } from "./lecture-recall";
import { LectureTranscript } from "./lecture-transcript";

const POLL_MS = 4000;

const WIDE = "(min-width: 1024px)";
const isWide = () => window.matchMedia(WIDE).matches;
function subscribeWide(onChange: () => void) {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

const HEADING = "text-[20px] wght-600 tracking-[-0.02em] text-fg";
const WRAP = "break-keep [overflow-wrap:anywhere]";

function NoteGroup({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="glass-card home-glass overflow-hidden">
      <h2 id={id} className={`${HEADING} px-5 pt-5 pb-3 sm:px-6 sm:pt-6`}>
        {title}
      </h2>
      <ul>{children}</ul>
    </section>
  );
}

function NoteRow({
  at,
  title,
  onPlay,
  children,
}: {
  at: number;
  title: string;
  onPlay: (time: number) => void;
  children: ReactNode;
}) {
  return (
    <li className="flex gap-2 border-t border-fg/10 px-3 py-3 sm:px-4">
      <button
        type="button"
        onClick={() => onPlay(at)}
        aria-label={`${formatClock(at)}부터 듣기`}
        className="h-11 min-w-14 shrink-0 rounded-[12px] px-2 text-[15px] tabular-nums text-accent active:bg-accent-soft"
      >
        {formatClock(at)}
      </button>
      <div className="min-w-0 flex-1 py-2.5 pr-2 text-[15px] leading-relaxed text-fg-muted">
        <h3 className={`text-[16px] leading-snug wght-600 text-fg ${WRAP}`}>{title}</h3>
        <div className="mt-1">{children}</div>
      </div>
    </li>
  );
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
  const [linked, setLinked] = useState<string[]>(initial.linkedMaterialIds);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(
    notice === "retry" || initial.status === "uploading"
      ? "녹음은 저장됐지만 정리를 시작하지 못했어요. 아래에서 다시 시도해 주세요."
      : null,
  );
  const player = useLecturePlayer(recording.id, recording.durationSeconds);

  const processing = recording.status === "processing";
  // Saved, but nothing is running yet: offer the retry instead of a progress message.
  const notStarted = recording.status === "uploading";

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
      setMessage(clientErrorMessage(e, "다시 정리하지 못했어요."));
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
  const highlights = useMemo(
    () =>
      buildHighlights({
        emphasis: recording.notes?.emphasis ?? [],
        bookmarks: recording.bookmarks,
        transcript: recording.transcript,
        durationSeconds: recording.durationSeconds,
      }),
    [recording],
  );
  const markedAt = useMemo(() => (recording.notes?.emphasis ?? []).map((e) => e.at), [recording]);
  const materialTitle = (key: string) => notes?.materials.find((m) => m.key === key);

  const wide = useSyncExternalStore(subscribeWide, isWide, () => false);
  // Beside the notes on a computer; docked in thumb reach on phones and tablets.
  const playerBar = (
    <LecturePlayer
      player={player}
      bookmarks={recording.bookmarks}
      emphasis={recording.notes?.emphasis}
    />
  );

  return (
    <div>
      <header className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="break-keep text-[30px] leading-[1.15] wght-600 tracking-[-0.03em] text-fg [overflow-wrap:anywhere] sm:text-[40px]">
            {recording.title}
          </h1>
          <p className="mt-2 text-[15px] text-fg-muted">
            {new Date(recording.recordedAt).toLocaleDateString("ko-KR", {
              month: "long",
              day: "numeric",
              weekday: "short",
              timeZone: "Asia/Seoul",
            })}
            {", "}
            {spokenLength(recording.durationSeconds)}
          </p>
        </div>
      </header>

      {processing ? (
        <div className="glass-card home-glass mt-5 px-4 pt-6 pb-5" role="status">
          <StepRail
            steps={lectureSteps(
              recording.stage === "organizing" ? "organize" : "transcribe",
              recording.mimeType !== "text/plain",
            )}
            label="녹음 정리 단계"
            className="mx-auto max-w-md"
          />
          <p className="mt-4 break-keep text-center text-sm text-fg">
            {recording.stage === "organizing"
              ? "받아쓰기를 마쳤어요. 요약과 강의자료 연결을 정리하는 중이에요."
              : "받아쓰는 중이에요. 강의가 길면 몇 분 걸려요."}
          </p>
          <p className="mt-1 text-center text-xs text-fg-muted">
            이제 이 화면을 나가도 계속 진행돼요.
          </p>
        </div>
      ) : null}
      {recording.errorMessage || message || notStarted ? (
        <div
          className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-urgent-soft px-4 py-3 text-sm text-fg"
          role="alert"
        >
          <span className="mr-auto">
            {message ?? recording.errorMessage ?? "아직 정리를 시작하지 않았어요."}
          </span>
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
        className="glass-card home-glass mt-5 grid grid-cols-2 gap-1 rounded-full! p-1 lg:hidden"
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
            className="min-h-11 rounded-full text-[16px] wght-500 text-fg-muted transition-colors aria-selected:bg-fg aria-selected:wght-600 aria-selected:text-bg"
          >
            {key === "notes" ? "정리" : "받아쓰기"}
          </button>
        ))}
      </div>

      <div className="mt-5 grid gap-6 lg:mt-7 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div
          className={tab === "notes" ? "min-w-0 space-y-4" : "hidden min-w-0 space-y-4 lg:block"}
        >
          {notes ? (
            <>
              {highlights.length ? (
                <LectureHighlightsCard highlights={highlights} player={player} />
              ) : null}

              <section aria-labelledby="sum-title" className="glass-card home-glass p-5 sm:p-6">
                <h2 id="sum-title" className={HEADING}>
                  오늘 배운 것
                </h2>
                <ul className="mt-3 space-y-3 text-[17px] leading-[1.55] text-fg">
                  {notes.summary.map((line) => (
                    <li key={line} className={WRAP}>
                      {line}
                    </li>
                  ))}
                </ul>
              </section>

              <LectureRecall questions={notes.reviewQuestions} onPlay={player.playFrom} />

              {notes.sections.length ? (
                <NoteGroup id="flow-title" title="수업 흐름">
                  {notes.sections.map((section) => (
                    <NoteRow
                      key={`${section.start}-${section.title}`}
                      at={section.start}
                      title={section.title}
                      onPlay={player.playFrom}
                    >
                      <p className={WRAP}>{section.summary}</p>
                      {section.coverage === "not-in-material" && notes.materials.length ? (
                        <p className="mt-1.5 text-[13px] wght-600 text-warn">
                          강의자료에 없는 내용
                        </p>
                      ) : null}
                      {section.materialRefs.map((ref) => {
                        const material = materialTitle(ref.material);
                        if (!material) return null;
                        return (
                          <Link
                            key={`${ref.material}-${ref.page}`}
                            href={`/dashboard/study/${courseId}/${material.id}`}
                            className={`mt-1 flex min-h-11 items-center text-[15px] wght-600 text-accent ${WRAP}`}
                          >
                            {material.title} {ref.page}쪽
                          </Link>
                        );
                      })}
                    </NoteRow>
                  ))}
                </NoteGroup>
              ) : null}

              {notes.beyondMaterial.length ? (
                <NoteGroup id="beyond-title" title="수업에서만 들은 이야기">
                  {notes.beyondMaterial.map((item) => (
                    <NoteRow
                      key={`${item.at}-${item.point}`}
                      at={item.at}
                      title={item.point}
                      onPlay={player.playFrom}
                    >
                      <p className={WRAP}>“{item.quote}”</p>
                    </NoteRow>
                  ))}
                </NoteGroup>
              ) : null}

              {notes.keyConcepts.length ? (
                <NoteGroup id="concept-title" title="핵심 개념">
                  {notes.keyConcepts.map((concept) => (
                    <NoteRow
                      key={concept.term}
                      at={concept.at}
                      title={concept.term}
                      onPlay={player.playFrom}
                    >
                      <p className={WRAP}>{concept.explanation}</p>
                    </NoteRow>
                  ))}
                </NoteGroup>
              ) : null}

              <p className="break-keep px-1 text-[13px] leading-relaxed text-fg-muted">
                AI가 받아쓰기를 바탕으로 정리했어요. 시각을 눌러 원래 수업을 확인해 주세요.
                {notes.droppedItems
                  ? ` 근거를 확인하지 못한 ${notes.droppedItems}개 항목은 뺐어요.`
                  : ""}
              </p>
            </>
          ) : !processing ? (
            <p className="text-[15px] text-fg-muted">아직 정리된 내용이 없어요.</p>
          ) : null}

          {materials.length && !processing && recording.transcript.length ? (
            <details className="glass-card home-glass p-5 text-fg sm:p-6">
              <summary className="min-h-7 cursor-pointer text-[17px] wght-600">
                다른 강의자료로 다시 정리
              </summary>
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
                      <span className={WRAP}>{m.title}</span>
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
            </details>
          ) : null}
          <button
            type="button"
            onClick={remove}
            disabled={busy || processing}
            className="inline-flex min-h-11 items-center gap-2 px-1 text-[15px] text-fg-muted hover:text-urgent disabled:opacity-50"
          >
            <Trash2 size={17} aria-hidden /> 이 녹음 지우기
          </button>
        </div>

        <section
          aria-labelledby="tr-title"
          className={`min-w-0 lg:sticky lg:top-5 lg:self-start ${tab === "transcript" ? "block" : "hidden lg:block"}`}
        >
          {wide ? <div className="mb-4">{playerBar}</div> : null}
          <LectureTranscript
            transcript={recording.transcript}
            player={player}
            processing={processing}
            visible={tab === "transcript"}
            markedAt={markedAt}
            bookmarks={recording.bookmarks}
          />
        </section>
      </div>
      {wide ? null : (
        <div className="sticky bottom-[calc(4px+var(--jobs-dock-h,0px))] z-20 mt-6 md:bottom-5">
          {playerBar}
        </div>
      )}
    </div>
  );
}
