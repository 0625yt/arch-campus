"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { ask } from "@/components/ask";
import { lectureSteps } from "@/components/lecture-upload-status";
import plain from "@/components/plain.module.css";
import { StepRail } from "@/components/step-rail";
import { clientErrorMessage } from "@/lib/client-error";
import type { LectureRecordingView } from "@/lib/data/lecture-recordings";
import { buildHighlights, spokenLength } from "@/lib/lecture-highlights";
import { lecturePageStart } from "@/lib/lecture-material";
import { lectureNotesText } from "@/lib/lecture-notes-text";
import {
  canReorganize,
  formatClock,
  type LectureBookmarkT,
  MAX_LINKED_MATERIALS,
} from "@/lib/lecture-recording";
import { deleteLectureAudio } from "@/lib/lecture-store";
import { ChatPanel } from "../../[material]/chat-panel";
import { LectureAnnouncements } from "./lecture-announcements";
import { LectureHighlightsCard } from "./lecture-highlights-card";
import { MoreRow, RenameLecture } from "./lecture-more";
import { AttachAudio, LecturePlayer, useLecturePlayer } from "./lecture-player";
import { LectureRecall } from "./lecture-recall";
import { type LectureQuiz, LectureStudy } from "./lecture-study";
import { LectureTranscript } from "./lecture-transcript";

const POLL_MS = 4000;

const WIDE = "(min-width: 1024px)";
const isWide = () => window.matchMedia(WIDE).matches;
function subscribeWide(onChange: () => void) {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

const HEADING = plain.title;
const WRAP = "break-keep [overflow-wrap:anywhere]";

function NoteGroup({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className={`${HEADING} mb-3`}>
        {title}
      </h2>
      <ul>{children}</ul>
    </section>
  );
}

function NoteRow({
  at,
  title,
  silent,
  onPlay,
  children,
}: {
  at: number;
  title: string;
  /** No audio here: the time opens the transcript instead. */
  silent: boolean;
  onPlay: (time: number) => void;
  children: ReactNode;
}) {
  return (
    <li className="flex gap-2 border-t border-[var(--color-rule)] py-3 first:border-t-0">
      <button
        type="button"
        onClick={() => onPlay(at)}
        aria-label={`${formatClock(at)}${silent ? " 받아쓰기 보기" : "부터 듣기"}`}
        className="h-11 min-w-13 shrink-0 rounded-[12px] pr-2 text-left text-[15px] tabular-nums text-accent active:bg-accent-soft"
      >
        {formatClock(at)}
      </button>
      <div className="min-w-0 flex-1 py-2.5 text-[16px] leading-[25px] tracking-[-0.02em] text-sub">
        <h3 className={`text-[16px] leading-snug wght-600 text-fg ${WRAP}`}>{title}</h3>
        <div className="mt-1">{children}</div>
      </div>
    </li>
  );
}

export function LectureView({
  course,
  initial,
  materials,
  quizzes = [],
  quizJobId = null,
  calendarIds = [],
  startAt = null,
  notice,
}: {
  course: { id: string; name: string; color: string | null };
  initial: LectureRecordingView;
  materials: { id: string; title: string }[];
  /** Question sets made from this lecture, newest first. */
  quizzes?: LectureQuiz[];
  quizJobId?: string | null;
  /** Calendar entries already made from the dates in this lecture. */
  calendarIds?: string[];
  /** Opens at this second, from a question's source or the exam list. */
  startAt?: number | null;
  notice: "retry" | null;
}) {
  const courseId = course.id;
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
  const [focus, setFocus] = useState<{ at: number; tap: number } | null>(null);
  const [materialId, setMaterialId] = useState(initial.materialId);
  const [chat, setChat] = useState<"never" | "open" | "closed">("never");
  const [renaming, setRenaming] = useState(false);
  const [copied, setCopied] = useState(false);
  const player = useLecturePlayer(recording.id, recording.durationSeconds);
  const { status: audio, playFrom, moveTo } = player;
  const silent = audio === "missing" || audio === "error";

  const showWords = useCallback((at: number) => {
    setTab("transcript");
    setFocus((prev) => ({ at, tap: (prev?.tap ?? 0) + 1 }));
  }, []);
  /** Every time on this page leads somewhere: the sound when it is here, else the words. */
  const openAt = useCallback(
    (at: number) => (silent ? showWords(at) : playFrom(at)),
    [silent, showWords, playFrom],
  );
  const arrived = useRef(false);
  useEffect(() => {
    if (startAt === null || arrived.current || audio === "loading") return;
    arrived.current = true;
    moveTo(startAt);
    showWords(startAt);
  }, [audio, moveTo, showWords, startAt]);

  const processing = recording.status === "processing";
  // Saved, but nothing is running yet: offer the retry instead of a progress message.
  const notStarted = recording.status === "uploading";

  // Marks can be made faster than they are saved. One request runs at a time and carries the
  // newest list, so an older one can never land last.
  const marks = useRef(initial.bookmarks);
  const savedMarks = useRef(initial.bookmarks);
  const savingMarks = useRef(false);

  useEffect(() => {
    if (!processing) return;
    const timer = setInterval(async () => {
      const savedBefore = savedMarks.current;
      const res = await fetch(`/api/lectures/${recording.id}`, { cache: "no-store" })
        .then((r) => r.json())
        .catch(() => null);
      if (res?.ok) {
        // A mark made while this answer was on its way is newer than the answer.
        if (!savingMarks.current && savedMarks.current === savedBefore) {
          savedMarks.current = res.recording.bookmarks;
          marks.current = savedMarks.current;
        }
        setRecording({ ...res.recording, bookmarks: marks.current });
        setLinked(res.recording.linkedMaterialIds);
        if (res.recording.materialId) setMaterialId(res.recording.materialId);
      }
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [processing, recording.id]);

  async function saveMarks(next: LectureBookmarkT[]) {
    marks.current = next;
    setRecording((prev) => ({ ...prev, bookmarks: next }));
    if (savingMarks.current) return;
    savingMarks.current = true;
    while (savedMarks.current !== marks.current) {
      const sent = marks.current;
      const res = await fetch(`/api/lectures/${recording.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ bookmarks: sent }),
      })
        .then((r) => r.json())
        .catch(() => null);
      if (res?.ok) savedMarks.current = sent;
      else if (marks.current === sent) {
        const kept = savedMarks.current;
        marks.current = kept;
        setRecording((prev) => ({ ...prev, bookmarks: kept }));
        setMessage("표시를 저장하지 못했어요. 연결을 확인하고 다시 눌러 주세요.");
      }
    }
    savingMarks.current = false;
  }
  function mark(at: number, note = "") {
    if (marks.current.some((b) => b.at === at && b.note === note)) return;
    if (marks.current.length >= 200) {
      return setMessage("표시는 수업 하나에 200개까지 할 수 있어요.");
    }
    void saveMarks(
      [...marks.current, { at, kind: "important" as const, note }].sort((a, b) => a.at - b.at),
    );
  }

  const ensureMaterial = useCallback(async () => {
    if (materialId) return materialId;
    const res = await fetch(`/api/lectures/${recording.id}/material`, { method: "POST" }).then(
      (r) => r.json(),
    );
    if (!res.ok) throw new Error(res.error);
    setMaterialId(res.materialId);
    return res.materialId as string;
  }, [materialId, recording.id]);

  async function rename(title: string) {
    setRenaming(false);
    const before = recording.title;
    setRecording((prev) => ({ ...prev, title }));
    const res = await fetch(`/api/lectures/${recording.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title }),
    })
      .then((r) => r.json())
      .catch(() => null);
    if (res?.ok) return router.refresh();
    setRecording((prev) => ({ ...prev, title: before }));
    setMessage("제목을 바꾸지 못했어요. 다시 시도해 주세요.");
  }

  async function copyNotes() {
    if (!recording.notes) return;
    try {
      await navigator.clipboard.writeText(lectureNotesText(recording.title, recording.notes));
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      setMessage("복사하지 못했어요. 브라우저에서 복사를 허용해 주세요.");
    }
  }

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
        body: JSON.stringify({ reorganize: withLinks || recording.status === "ready" }),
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
      !(await ask({
        title: "이 강의를 지울까요?",
        description: "녹음과 받아쓰기, 정리를 모두 지워요. 이 기기의 녹음 파일도 지워져요.",
        confirmLabel: "지우기",
        destructive: true,
      }))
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
      slim={tab === "notes" && Boolean(notes)}
      onMark={mark}
      onUnmark={(at) => {
        const index = marks.current.findLastIndex((b) => b.at === at && !b.note);
        if (index >= 0) void saveMarks(marks.current.filter((_, i) => i !== index));
      }}
    />
  );
  const written = recording.transcript.length > 0;

  return (
    <div>
      <header className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="break-keep text-[30px] leading-[36px] wght-700 tracking-[-0.045em] text-fg [overflow-wrap:anywhere] sm:text-[40px] sm:leading-[46px]">
            {recording.title}
          </h1>
          <p className="mt-2 text-[16px] tracking-[-0.02em] text-sub">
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
        <div className="mx-auto mt-4 max-w-md text-center" role="status">
          <Image
            src="/tools/record.webp"
            alt=""
            width={240}
            height={240}
            priority
            className={`mx-auto h-auto ${written ? "w-[120px]" : "w-[200px]"}`}
          />
          <p className="mt-2 break-keep text-[24px] leading-[30px] wght-700 tracking-[-0.045em] text-fg">
            {written ? "중요한 곳을 고르고 있어요" : "수업을 받아쓰고 있어요"}
          </p>
          <p className="mt-2 mb-7 break-keep text-[16px] leading-[24px] tracking-[-0.02em] text-sub">
            {written
              ? "받아쓴 글은 아래에서 먼저 볼 수 있어요."
              : "1시간 수업도 보통 몇 분이면 끝나요. 이 화면을 나가도 계속해요."}
          </p>
          <StepRail
            steps={lectureSteps(
              recording.stage === "organizing" ? "organize" : "transcribe",
              recording.mimeType !== "text/plain",
            )}
            label="녹음 정리 단계"
          />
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
          {!processing &&
          (recording.status !== "ready" || canReorganize(recording.errorMessage)) ? (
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

      {notes ? (
        <div
          className="mt-6 grid grid-cols-2 gap-1 rounded-[20px] bg-group p-1 lg:hidden"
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
              className="min-h-11 rounded-[16px] text-[16px] wght-500 text-sub aria-selected:bg-[var(--color-tile)] aria-selected:wght-600 aria-selected:text-fg"
            >
              {key === "notes" ? "정리" : "받아쓰기"}
            </button>
          ))}
        </div>
      ) : null}

      <div className="mt-5 grid gap-6 lg:mt-9 lg:gap-14 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div
          className={
            tab === "notes" || !notes ? "min-w-0 space-y-12" : "hidden min-w-0 space-y-12 lg:block"
          }
        >
          {notes ? (
            <>
              <LectureStudy
                lectureId={recording.id}
                course={course}
                materialId={materialId}
                ensureMaterial={ensureMaterial}
                quizzes={quizzes}
                activeJobId={quizJobId}
                onAsk={async () => {
                  await ensureMaterial();
                  setChat("open");
                }}
              />

              <section aria-labelledby="sum-title">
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

              <LectureAnnouncements
                lectureId={recording.id}
                courseId={courseId}
                items={notes.announcements ?? []}
                added={calendarIds}
                onPlay={openAt}
              />

              {highlights.length ? (
                <LectureHighlightsCard highlights={highlights} player={player} onShow={showWords} />
              ) : null}

              <LectureRecall
                questions={notes.reviewQuestions}
                onPlay={openAt}
                isForgotten={(item) =>
                  recording.bookmarks.some(
                    (b) => b.at === item.at && b.note === item.question.trim(),
                  )
                }
                onForgot={(item) => mark(item.at, item.question.trim())}
              />

              {notes.sections.length ? (
                <NoteGroup id="flow-title" title="수업 흐름">
                  {notes.sections.map((section) => (
                    <NoteRow
                      key={`${section.start}-${section.title}`}
                      at={section.start}
                      title={section.title}
                      silent={silent}
                      onPlay={openAt}
                    >
                      <p className={WRAP}>{section.summary}</p>
                      {section.coverage === "not-in-material" && notes.materials.length ? (
                        <p className="mt-1.5 text-[14px] wght-560 text-warn">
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
                      silent={silent}
                      onPlay={openAt}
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
                      silent={silent}
                      onPlay={openAt}
                    >
                      <p className={WRAP}>{concept.explanation}</p>
                    </NoteRow>
                  ))}
                </NoteGroup>
              ) : null}

              <p className="break-keep text-[14px] leading-[21px] text-sub">
                AI가 받아쓰기를 바탕으로 정리했어요. 시각을 눌러 원래 수업을 확인해 주세요.
                {notes.droppedItems
                  ? ` 근거를 확인하지 못한 ${notes.droppedItems}개 항목은 뺐어요.`
                  : ""}
              </p>
            </>
          ) : null}

          {materials.length && !processing && recording.transcript.length ? (
            <details className="text-fg">
              <summary className="min-h-11 cursor-pointer py-2.5 text-[17px] wght-600">
                다른 강의자료로 다시 정리
              </summary>
              <p className={plain.note}>
                고르지 않으면 내용이 비슷한 자료를 자동으로 골라요. 다시 정리해도 받아쓰기 시간은
                차감되지 않아요.
              </p>
              <ul className="mt-2 max-h-64 overflow-y-auto">
                {materials.map((m) => (
                  <li key={m.id}>
                    <label className={plain.check}>
                      <input
                        type="checkbox"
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
                className={`${plain.button} mt-2`}
              >
                이 자료로 다시 정리
              </button>
            </details>
          ) : null}
          {processing ? null : (
            <ul className={`${plain.rows} mt-0!`} aria-label="녹음 관리">
              <MoreRow onClick={() => setRenaming(true)}>제목 바꾸기</MoreRow>
              {notes ? (
                <MoreRow onClick={copyNotes} value={copied ? "복사했어요" : undefined}>
                  정리한 글 복사
                </MoreRow>
              ) : null}
              <MoreRow onClick={remove} disabled={busy} danger>
                이 녹음 지우기
              </MoreRow>
            </ul>
          )}
        </div>

        {written || !processing ? (
          <section
            aria-labelledby="tr-title"
            className={`min-w-0 lg:sticky lg:top-5 lg:self-start ${tab === "transcript" || !notes ? "block" : "hidden lg:block"}`}
          >
            {silent && written ? (
              <div className="mb-3">
                <AttachAudio player={player} />
              </div>
            ) : wide && !silent ? (
              <div className="mb-4">{playerBar}</div>
            ) : null}
            <LectureTranscript
              focus={focus}
              transcript={recording.transcript}
              player={player}
              processing={processing}
              visible={tab === "transcript" || !notes || wide}
              markedAt={markedAt}
              bookmarks={recording.bookmarks}
            />
          </section>
        ) : null}
      </div>
      {!wide && !silent ? (
        <div className="sticky bottom-1 z-20 mt-6 md:bottom-5">{playerBar}</div>
      ) : null}
      {chat !== "never" && materialId ? (
        <ChatPanel
          open={chat === "open"}
          onClose={() => setChat("closed")}
          materialId={materialId}
          materialTitle={recording.title}
          pageLabel={(page) => `수업 ${formatClock(lecturePageStart(page))}쯤`}
          onJumpPage={(page) => {
            // The panel covers a phone, so step out of the way of what was asked for.
            if (!wide) setChat("closed");
            openAt(lecturePageStart(page));
          }}
        />
      ) : null}
      {renaming ? (
        <RenameLecture
          open
          title={recording.title}
          onClose={() => setRenaming(false)}
          onSave={rename}
        />
      ) : null}
    </div>
  );
}
