"use client";

import { Upload } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ask } from "@/components/ask";
import { LectureUploadCard, useLectureUpload } from "@/components/lecture-upload-status";
import { Modal } from "@/components/modal";
import plain from "@/components/plain.module.css";
import { SoftLoader } from "@/components/soft-loader";
import form from "@/components/tool-form.module.css";
import {
  type FinishedRecording,
  liveTranscriptSupported,
  useLectureRecorder,
} from "@/lib/hooks/use-lecture-recorder";
import { kstDateKey, kstDateKeyToIso, kstTimeLabel } from "@/lib/kst";
import {
  decodeTranscriptBytes,
  formatClock,
  isTranscriptFile,
  LECTURE_MAX_BYTES,
  LECTURE_TRANSCRIBE_MAX_SECONDS,
  normalizeAudioMime,
  parseTranscriptFile,
  TRANSCRIPT_FILE_MAX_BYTES,
  type TranscriptSegmentT,
  validateLectureUpload,
} from "@/lib/lecture-recording";
import {
  clearDraft,
  LECTURE_CONSENT_KEY,
  loadDraft,
  requestPersistentStorage,
} from "@/lib/lecture-store";
import {
  dismissLectureUpload,
  isLectureUploadActive,
  type LectureUploadState,
  startLectureUpload,
} from "@/lib/lecture-upload";
import { RecordingStage } from "./recording-stage";

interface Usage {
  usedMinutes: number;
  limitMinutes: number;
  remainingMinutes: number;
}

interface Pending {
  blob: Blob;
  mimeType: string;
  filename: string;
  durationSeconds: number;
  startedAt: string;
  source: "record" | "upload";
  bookmarks: FinishedRecording["bookmarks"];
  live: TranscriptSegmentT[];
  peaks: number[];
  mutedSeconds?: number;
  /** Audio our own recorder made; a picked file is never played back here. */
  recorded?: Blob;
  /** Set for an uploaded transcript file (txt·srt·vtt): no audio, nothing to transcribe. */
  transcript?: { timed: boolean };
}

/**
 * First launch: students bring their own recording (audio file or exported transcript).
 * In-app recording stays in the code and returns when this is true.
 */
const IN_APP_RECORDING = false;

function defaultTitle(courseName: string, iso: string): string {
  const d = new Date(iso);
  return `${courseName} ${d.getMonth() + 1}월 ${d.getDate()}일 강의`;
}

function readAudioDuration(file: Blob): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    const finish = (seconds: number) => {
      clearTimeout(timeout);
      URL.revokeObjectURL(url);
      resolve(seconds);
    };
    // Some phones never report a file they cannot open.
    const timeout = setTimeout(() => finish(0), 20_000);
    audio.preload = "metadata";
    audio.onloadedmetadata = () => finish(Number.isFinite(audio.duration) ? audio.duration : 0);
    audio.onerror = () => finish(0);
    audio.src = url;
    audio.load();
  });
}

/** Lets the student hear the recording before it is transcribed, and says if sound is missing. */
function RecordingCheck({ recorded, muted }: { recorded: Blob; muted: number }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const next = URL.createObjectURL(recorded);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [recorded]);
  return (
    <div className="mt-4">
      {url ? (
        // biome-ignore lint/a11y/useMediaCaption: the transcript does not exist yet
        <audio controls src={url} aria-label="방금 녹음 들어 보기" className="w-full" />
      ) : null}
      {muted >= 1 ? (
        <p role="status" className="mt-2 break-keep text-[14px] leading-relaxed text-urgent">
          녹음 중 {formatClock(muted)} 동안 마이크가 멈춰 있었어요. 그 부분은 소리가 없을 수 있어요.
        </p>
      ) : null}
    </div>
  );
}

/** A lecture cannot be recorded twice, so throwing one away always asks first. */
function confirmDiscard() {
  return ask({
    title: "이 녹음을 버릴까요?",
    description: "버린 녹음은 되돌릴 수 없어요.",
    confirmLabel: "버리기",
    destructive: true,
  });
}

export function LectureRecorder({
  courseId,
  courseName,
  usage,
  inApp = IN_APP_RECORDING,
  compact = false,
}: {
  courseId: string;
  courseName: string;
  usage: Usage;
  /** Recording inside the app; off until it is checked on real phones. */
  inApp?: boolean;
  /** Past lectures follow below, so the uploader takes one row instead of the screen. */
  compact?: boolean;
}) {
  const router = useRouter();
  const recorder = useLectureRecorder(courseId);
  const [consented, setConsented] = useState<boolean | null>(null);
  const [agree, setAgree] = useState([false, false, false]);
  const [liveOn, setLiveOn] = useState(false);
  const [liveSupported, setLiveSupported] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [draftInfo, setDraftInfo] = useState<{ seconds: number } | null>(null);
  const [draftFailed, setDraftFailed] = useState(false);
  const [title, setTitle] = useState("");
  const [mode, setMode] = useState<"gemini" | "live">("gemini");
  const [opening, setOpening] = useState(false);
  const anyUpload = useLectureUpload();
  // Another course's upload stays in the strip on top; this page keeps working.
  const upload = anyUpload?.courseId === courseId ? anyUpload : null;
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState("");
  const [pasteError, setPasteError] = useState<string | null>(null);
  const titleId = useId();

  useEffect(() => {
    setConsented(localStorage.getItem(LECTURE_CONSENT_KEY) === "yes");
    const supported = liveTranscriptSupported();
    setLiveSupported(supported);
    // Phones usually cannot share the microphone between recording and recognition.
    setLiveOn(supported && !/Android|iPhone|iPad/i.test(navigator.userAgent));
  }, []);

  const lookForDraft = useCallback(async () => {
    try {
      const draft = await loadDraft(courseId);
      setDraftInfo(draft?.chunks.length ? { seconds: draft.elapsedSeconds } : null);
      setDraftFailed(false);
    } catch {
      setDraftFailed(true);
    }
  }, [courseId]);
  useEffect(() => {
    void lookForDraft();
  }, [lookForDraft]);

  function review(next: Pending) {
    setPending(next);
    setTitle(defaultTitle(courseName, next.startedAt));
    const minutes = Math.ceil(next.durationSeconds / 60);
    const tooLong =
      minutes > usage.remainingMinutes || next.durationSeconds > LECTURE_TRANSCRIBE_MAX_SECONDS;
    setMode(tooLong && next.live.length ? "live" : "gemini");
  }

  async function recoverDraft() {
    let draft: Awaited<ReturnType<typeof loadDraft>>;
    try {
      draft = await loadDraft(courseId);
    } catch {
      return setDraftFailed(true);
    }
    setDraftFailed(false);
    if (!draft?.chunks.length) return setDraftInfo(null);
    const blob = new Blob(draft.chunks, { type: draft.mimeType });
    setDraftInfo(null);
    review({
      blob,
      recorded: blob,
      mimeType: draft.mimeType,
      filename: "recording",
      durationSeconds: Math.max(1, draft.elapsedSeconds),
      startedAt: draft.startedAt,
      source: "record",
      bookmarks: draft.bookmarks,
      live: draft.live,
      peaks: draft.peaks ?? [],
    });
  }

  async function discardDraft() {
    if (!(await confirmDiscard())) return;
    try {
      await clearDraft(courseId);
      setDraftInfo(null);
    } catch {
      setError("녹음을 지우지 못했어요. 잠시 후 다시 시도해 주세요.");
    }
  }

  function acceptConsent() {
    localStorage.setItem(LECTURE_CONSENT_KEY, "yes");
    setConsented(true);
  }

  async function startRecording() {
    setError(null);
    void requestPersistentStorage();
    await recorder.start({ live: liveOn });
  }

  async function stopRecording() {
    const finished = await recorder.stop();
    if (!finished) return;
    review({ ...finished, recorded: finished.blob, filename: "recording", source: "record" });
  }

  // The microphone went away mid-class: go straight to what was captured so far.
  const cutOff = recorder.cutOff;
  const reviewRef = useRef(review);
  useEffect(() => {
    reviewRef.current = review;
  });
  useEffect(() => {
    if (!cutOff) return;
    reviewRef.current({
      ...cutOff,
      recorded: cutOff.blob,
      filename: "recording",
      source: "record",
    });
    setError("마이크 연결이 끊겨서 녹음이 끝났어요. 여기까지 담은 건 그대로 있어요.");
  }, [cutOff]);

  // Hard stop at the paid transcription cap so a forgotten recorder never runs past it.
  const stopRef = useRef(stopRecording);
  useEffect(() => {
    stopRef.current = stopRecording;
  });
  const autoStopped = useRef(false);
  useEffect(() => {
    if (recorder.state !== "recording" && recorder.state !== "paused") {
      autoStopped.current = false;
      return;
    }
    // A few seconds early so timer lag can never produce a file just over the cap.
    if (recorder.elapsed >= LECTURE_TRANSCRIBE_MAX_SECONDS - 5 && !autoStopped.current) {
      autoStopped.current = true;
      stopRef.current().catch(() => {
        // Let the next tick try again and tell the student to stop by hand.
        autoStopped.current = false;
        setError("1시간이 되어 녹음을 멈추려 했지만 실패했어요. 정지 버튼을 눌러 주세요.");
      });
    }
  }, [recorder.elapsed, recorder.state]);

  async function onTranscriptFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (file.size > TRANSCRIPT_FILE_MAX_BYTES) {
      return setError("받아쓴 글 파일이 너무 커요. 2MB 이하로 올려 주세요.");
    }
    let text: string;
    try {
      text = decodeTranscriptBytes(await file.arrayBuffer());
    } catch {
      return setError("파일을 읽지 못했어요. 파일이 기기에 있는지 확인하고 다시 골라 주세요.");
    }
    const problem = reviewTranscript(text, {
      filename: file.name,
      startedAt: new Date(file.lastModified || Date.now()).toISOString(),
      title: file.name.replace(/\.[^.]+$/, "").slice(0, 120),
    });
    if (problem) setError(problem);
  }

  /** Opens the review for written text, or returns what is wrong with it. */
  function reviewTranscript(
    text: string,
    from: { filename: string; startedAt: string; title: string },
  ): string | null {
    const parsed = parseTranscriptFile(text);
    if (!parsed.segments.length) return "받아쓴 글을 찾지 못했어요. 내용을 확인해 주세요.";
    if (parsed.truncated) return "받아쓴 글이 너무 길어요. 강의 하나씩 나눠서 올려 주세요.";
    setPending({
      blob: new Blob([text], { type: "text/plain" }),
      mimeType: "text/plain",
      filename: from.filename,
      durationSeconds: parsed.durationSeconds,
      startedAt: from.startedAt,
      source: "upload",
      bookmarks: [],
      live: parsed.segments,
      peaks: [],
      transcript: { timed: parsed.timed },
    });
    setMode("live");
    setTitle(from.title);
    return null;
  }

  function reviewPastedText() {
    const startedAt = new Date().toISOString();
    const problem = reviewTranscript(pasted, {
      filename: "pasted.txt",
      startedAt,
      title: defaultTitle(courseName, startedAt),
    });
    setPasteError(problem);
    if (problem) return;
    setPasting(false);
    setPasted("");
    setError(null);
  }

  /** Files and pasted text carry no class date, and "next Tuesday" depends on it. */
  function changeClassDay(day: string) {
    if (
      !pending ||
      !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
      day < "2000" ||
      day > kstDateKey(new Date())
    )
      return;
    const startedAt = kstDateKeyToIso(day, kstTimeLabel(pending.startedAt));
    if (title === defaultTitle(courseName, pending.startedAt)) {
      setTitle(defaultTitle(courseName, startedAt));
    }
    setPending({ ...pending, startedAt });
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (isTranscriptFile(file.name, file.type)) return onTranscriptFile(file);
    setError(null);
    const mime = normalizeAudioMime(file.type, file.name);
    setOpening(true);
    const durationSeconds = await readAudioDuration(file);
    setOpening(false);
    const invalid = validateLectureUpload({ mime, sizeBytes: file.size, durationSeconds });
    if (invalid || !mime) return setError(invalid);
    review({
      blob: file,
      mimeType: mime,
      filename: file.name,
      durationSeconds,
      startedAt: new Date(file.lastModified || Date.now()).toISOString(),
      source: "upload",
      bookmarks: [],
      live: [],
      peaks: [],
    });
    setTitle(file.name.replace(/\.[^.]+$/, "").slice(0, 120));
  }

  function submit() {
    if (!pending) return;
    setError(null);
    const transcriptFile = Boolean(pending.transcript);
    const started = startLectureUpload({
      courseId,
      title: title.trim() || defaultTitle(courseName, pending.startedAt),
      source: pending.source,
      filename: pending.filename,
      mimeType: pending.mimeType,
      blob: pending.blob,
      durationSeconds: pending.durationSeconds,
      recordedAt: pending.startedAt,
      bookmarks: pending.bookmarks,
      live: pending.live,
      peaks: pending.peaks,
      uploadAudio: !transcriptFile && mode === "gemini",
      transcriptFile,
    });
    if (!started) {
      setError("다른 강의를 올리는 중이에요. 그 강의를 마친 뒤에 다시 눌러 주세요.");
    }
  }

  // Open the lecture only when this page watched the upload finish.
  const watched = useRef(false);
  const [leaving, setLeaving] = useState<LectureUploadState | null>(null);
  useEffect(() => {
    if (isLectureUploadActive(upload)) watched.current = true;
    else if (upload?.phase === "done" && upload.href && watched.current) {
      watched.current = false;
      // Keep the finished card up while the next page loads instead of flashing the form.
      setLeaving(upload);
      router.push(upload.href);
      dismissLectureUpload();
    }
  }, [router, upload]);

  const recording = recorder.state === "recording" || recorder.state === "paused";

  if (consented === false) {
    const items = [
      "교수님께 녹음 허락을 받았거나, 학교나 수업 규정상 녹음이 허용된 수업이에요.",
      "녹음과 받아쓰기는 나만 복습용으로 쓰고, 다른 사람에게 공유하거나 올리지 않아요.",
      "다른 학생의 목소리가 담길 수 있어요. 질문한 학생의 이름 같은 개인정보는 정리에서 가려요.",
    ];
    return (
      <section className="max-w-[640px] pt-2 text-fg" aria-labelledby={`${titleId}-consent`}>
        <h2 id={`${titleId}-consent`} className={plain.title}>
          녹음 전에 확인해 주세요
        </h2>
        <p className={plain.lead}>
          강의 내용은 교수님의 저작물이에요. 개인 복습 목적일 때만 녹음해 주세요.
        </p>
        <ul className={plain.rows}>
          {items.map((text, i) => (
            <li key={text}>
              <label className={plain.check}>
                <input
                  type="checkbox"
                  checked={agree[i]}
                  onChange={(e) =>
                    setAgree((prev) => prev.map((v, j) => (j === i ? e.target.checked : v)))
                  }
                />
                <span>{text}</span>
              </label>
            </li>
          ))}
        </ul>
        <button
          type="button"
          disabled={!agree.every(Boolean)}
          onClick={acceptConsent}
          className={`${form.go} mt-4 w-full sm:w-auto`}
        >
          동의하고 계속하기
        </button>
      </section>
    );
  }

  if (leaving) return <LectureUploadCard upload={leaving} />;
  // A running recorder must keep its stop button.
  if (upload && upload.phase !== "done" && !recording) return <LectureUploadCard upload={upload} />;

  if (pending) {
    const minutes = Math.ceil(pending.durationSeconds / 60);
    // Paid transcription takes one window per file; longer drafts use their live transcript.
    const overLimit =
      minutes > usage.remainingMinutes || pending.durationSeconds > LECTURE_TRANSCRIBE_MAX_SECONDS;
    return (
      <section className="max-w-[640px] pt-2 text-fg" aria-label="녹음 정리 준비">
        <h2 className={plain.count}>{formatClock(pending.durationSeconds)}</h2>
        <p className={plain.lead}>
          {pending.transcript
            ? `받아쓴 글 ${pending.live.length}문장${pending.transcript.timed ? "" : ", 시간은 어림이에요"}`
            : pending.source === "record"
              ? "녹음을 마쳤어요"
              : "고른 파일이에요"}
          {pending.bookmarks.length ? `, 중요 표시 ${pending.bookmarks.length}개` : ""}
        </p>
        {pending.recorded ? (
          <RecordingCheck recorded={pending.recorded} muted={pending.mutedSeconds ?? 0} />
        ) : null}
        <label htmlFor={titleId} className={`${form.label} mt-7 block`}>
          제목
        </label>
        <input
          id={titleId}
          value={title}
          maxLength={120}
          onChange={(e) => setTitle(e.target.value)}
          className={`${form.field} mt-2.5`}
        />
        {pending.source === "upload" ? (
          <>
            <label htmlFor={`${titleId}-day`} className={`${form.label} mt-7 block`}>
              수업한 날
            </label>
            <input
              id={`${titleId}-day`}
              type="date"
              required
              max={kstDateKey(new Date())}
              // Uncontrolled: a half-typed year must not be rewritten under the student.
              defaultValue={kstDateKey(pending.startedAt)}
              onChange={(e) => changeClassDay(e.target.value)}
              className={`${form.field} mt-2.5`}
            />
            <p className={plain.note}>“다음 주 시험” 같은 말을 이 날짜로 계산해요.</p>
          </>
        ) : null}
        {pending.transcript ? (
          <p className={plain.note}>
            받아쓴 글로 바로 정리해요. 이번 달 받아쓰기 시간은 쓰지 않아요.
            {pending.transcript.timed
              ? ""
              : " 파일에 시간 표시가 없어서 강의 시각은 글 길이로 어림했어요."}
          </p>
        ) : pending.live.length === 0 ? (
          <p className={overLimit ? plain.alert : plain.note}>
            {pending.durationSeconds > LECTURE_TRANSCRIBE_MAX_SECONDS
              ? "1시간이 넘는 녹음은 받아쓸 수 없어요. 나눠서 올려 주세요."
              : overLimit
                ? `이번 달 받아쓰기가 ${usage.remainingMinutes}분 남아서 이 녹음을 받아쓸 수 없어요.`
                : `받아쓰기 ${minutes}분을 써요. 이번 달에 ${usage.remainingMinutes}분 남아 있어요.`}
          </p>
        ) : (
          <fieldset className="mt-7">
            <legend className={form.label}>받아쓰기 방식</legend>
            <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
              <label
                className={`${form.choice} block px-5 py-4 has-[:disabled]:opacity-55`}
                data-on={mode === "gemini" || undefined}
              >
                <input
                  type="radio"
                  name="mode"
                  className="sr-only"
                  checked={mode === "gemini"}
                  disabled={overLimit}
                  onChange={() => setMode("gemini")}
                />
                <span className="block text-[15px] leading-[22px] break-keep">
                  <strong className="block text-[17px] wght-620">정확한 받아쓰기</strong>
                  <span className="text-fg-muted">
                    이번 달 {usage.remainingMinutes}분 남음, 이 녹음은 {minutes}분
                    {pending.durationSeconds > LECTURE_TRANSCRIBE_MAX_SECONDS
                      ? ". 1시간이 넘어 쓸 수 없어요"
                      : overLimit
                        ? ". 남은 시간이 부족해요"
                        : ""}
                  </span>
                </span>
              </label>
              <label
                className={`${form.choice} block px-5 py-4 has-[:disabled]:opacity-55`}
                data-on={mode === "live" || undefined}
              >
                <input
                  type="radio"
                  name="mode"
                  className="sr-only"
                  checked={mode === "live"}
                  onChange={() => setMode("live")}
                />
                <span className="block text-[15px] leading-[22px] break-keep">
                  <strong className="block text-[17px] wght-620">실시간 받아쓰기로 정리</strong>
                  <span className="text-fg-muted">
                    무료예요. 녹음 중 받아쓴 {pending.live.length}문장을 써서 정확도는 낮아요
                  </span>
                </span>
              </label>
            </div>
          </fieldset>
        )}
        {pending.transcript ? null : (
          <p className={plain.note}>
            녹음 원본은 이 기기에 저장돼요. 서버에 올린 사본은 받아쓰기가 끝나면 바로 지워요.
          </p>
        )}
        {error ? (
          <p role="alert" className={plain.alert}>
            {error}
          </p>
        ) : null}
        <div className="mt-7 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={submit}
            disabled={!pending.transcript && mode === "gemini" && overLimit}
            className={`${form.go} flex-1`}
          >
            {pending.transcript ? "정리하기" : "받아쓰고 정리하기"}
          </button>
          <button
            type="button"
            onClick={async () => {
              const wasRecording = pending.source === "record";
              if (wasRecording && !(await confirmDiscard())) return;
              setPending(null);
              setError(null);
              // Resetting the recorder clears the saved draft; an uploaded file is not it.
              if (wasRecording) await recorder.reset();
            }}
            className={form.soft}
          >
            버리기
          </button>
        </div>
      </section>
    );
  }

  if (recording) {
    return (
      <RecordingStage
        recorder={recorder}
        courseName={courseName}
        liveOn={liveOn}
        error={recorder.error ?? error}
        onStop={() => void stopRecording()}
      />
    );
  }

  const problem = recorder.error ?? error;
  return (
    <section
      aria-label={inApp ? "강의 녹음" : "강의 녹음 올리기"}
      className="text-fg"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void onFile(e.dataTransfer.files?.[0]);
      }}
    >
      {draftFailed ? (
        <div role="alert" className={`${plain.box} mb-4`}>
          <span className="block text-[16px] leading-relaxed break-keep">
            이 기기에 남은 녹음이 있는지 확인하지 못했어요. 새로 녹음하기 전에 다시 확인해 주세요.
          </span>
          <button
            type="button"
            onClick={() => void lookForDraft()}
            className={`${plain.button} mt-3.5`}
          >
            다시 확인
          </button>
        </div>
      ) : null}
      {draftInfo ? (
        <div className={`${plain.box} mb-4`}>
          <span className="block text-[17px] wght-560 break-keep">
            정리하지 않은 {formatClock(draftInfo.seconds)} 녹음이 있어요
          </span>
          <span className="mt-3.5 flex gap-2">
            <button type="button" onClick={recoverDraft} className={plain.main}>
              이어서 정리
            </button>
            <button type="button" onClick={discardDraft} className={plain.button}>
              지우기
            </button>
          </span>
        </div>
      ) : null}

      {inApp ? (
        <div className="flex flex-col items-center pb-8 text-center sm:py-10">
          <button
            type="button"
            onClick={startRecording}
            disabled={recorder.state === "starting" || consented === null}
            aria-label="녹음 시작"
            className="relative grid place-items-center rounded-[80px] disabled:opacity-60"
          >
            <Image
              src="/clay/tools/record.webp"
              alt=""
              width={240}
              height={240}
              priority
              className="h-auto w-[240px]"
            />
            {recorder.state === "starting" ? (
              <span className="absolute text-white">
                <SoftLoader size={34} />
              </span>
            ) : null}
          </button>
          <h2 className="mt-1 text-[28px] leading-[34px] wght-700 tracking-[-0.045em]">
            눌러서 녹음
          </h2>
          <p className="mt-2 max-w-[340px] break-keep text-[16px] leading-[24px] tracking-[-0.02em] text-sub">
            수업 중에 중요한 곳을 표시해 두면 끝나고 그 부분만 모아 들려 드려요.
          </p>
          {liveSupported ? (
            <label className="mt-5 flex min-h-11 cursor-pointer items-center gap-3 text-[16px] wght-500">
              녹음하면서 글로 보기
              <input
                type="checkbox"
                role="switch"
                aria-checked={liveOn}
                className="peer sr-only"
                checked={liveOn}
                onChange={(e) => setLiveOn(e.target.checked)}
              />
              <span
                aria-hidden
                className="relative h-[31px] w-[51px] rounded-full bg-fg/15 transition-colors after:absolute after:top-0.5 after:left-0.5 after:h-[27px] after:w-[27px] after:rounded-full after:bg-white after:shadow-sm after:transition-transform peer-checked:bg-[#34C759] peer-checked:after:translate-x-5 peer-focus-visible:outline-2 peer-focus-visible:outline-accent"
              />
            </label>
          ) : null}
        </div>
      ) : (
        <div
          className={
            compact
              ? "flex items-center gap-4 pb-4"
              : "flex flex-col items-center pb-8 text-center sm:py-10"
          }
        >
          <Image
            src="/clay/tools/record.webp"
            alt=""
            width={240}
            height={240}
            priority
            className={compact ? "-ml-2 h-auto w-[104px] shrink-0" : "h-auto w-[220px]"}
          />
          <div>
            <h2
              className={`break-keep wght-700 tracking-[-0.045em] ${compact ? "text-[22px] leading-[28px]" : "mt-1 text-[28px] leading-[34px]"}`}
            >
              {compact ? "오늘 수업 올리기" : "녹음한 수업을 올려 주세요"}
            </h2>
            <p className="mt-2 max-w-[340px] break-keep text-[16px] leading-[24px] tracking-[-0.02em] text-sub">
              {compact
                ? "강조한 곳과 일정을 찾고 문제까지 만들어요."
                : "교수님이 강조한 곳과 시험 일정을 찾고, 들은 내용으로 문제까지 만들어 드려요."}
            </p>
          </div>
        </div>
      )}

      <div
        className={
          inApp
            ? "flex flex-col items-center gap-3 text-center"
            : compact
              ? "flex flex-wrap items-center gap-2"
              : "flex flex-col items-center gap-3"
        }
      >
        {inApp ? (
          <p className="max-w-[340px] break-keep text-[15px] leading-[22px] text-sub">
            다른 앱으로 녹음했다면 파일이나 받아쓴 글을 올려 주세요.
          </p>
        ) : null}
        <button
          type="button"
          disabled={opening}
          onClick={() => fileRef.current?.click()}
          className={
            inApp
              ? form.soft
              : compact
                ? `${form.go} flex-1 sm:flex-none`
                : `${form.go} w-full max-w-[340px]`
          }
        >
          {opening ? <SoftLoader size={18} /> : <Upload size={18} aria-hidden />}
          {opening ? "파일 여는 중" : "파일 고르기"}
        </button>
        <button
          type="button"
          onClick={() => setPasting(true)}
          className={compact ? `${form.soft} flex-1 sm:flex-none` : plain.plainButton}
        >
          받아쓴 글 붙여넣기
        </button>
        {!inApp && !compact ? (
          <p className="max-w-[360px] break-keep text-center text-[14px] leading-[21px] text-sub">
            m4a, mp3 같은 녹음 파일이나 클로바노트에서 내보낸 txt를 올릴 수 있어요. 녹음 파일은{" "}
            {LECTURE_MAX_BYTES / 1024 / 1024}MB, 1시간까지예요.
          </p>
        ) : null}
        <input
          ref={fileRef}
          type="file"
          accept="audio/*,.m4a,.mp3,.wav,.webm,.ogg,.aac,.flac,.txt,.srt,.vtt,text/plain"
          className="sr-only"
          tabIndex={-1}
          aria-label="녹음 파일이나 받아쓴 글 고르기"
          onChange={(e) => {
            void onFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      <Modal
        open={pasting}
        onClose={() => setPasting(false)}
        title="받아쓴 글 붙여넣기"
        description="클로바노트나 다른 앱에서 복사한 글을 넣어 주세요. 받아쓰기 시간은 쓰지 않아요."
        size="md"
      >
        <textarea
          value={pasted}
          onChange={(e) => {
            setPasted(e.target.value);
            setPasteError(null);
          }}
          rows={9}
          aria-label="받아쓴 글"
          placeholder={"00:12 오늘은 큐를 보겠습니다.\n00:30 먼저 들어온 게 먼저 나갑니다."}
          className={`${form.field} min-h-[220px]`}
        />
        {pasteError ? (
          <p role="alert" className={plain.alert}>
            {pasteError}
          </p>
        ) : null}
        <button
          type="button"
          onClick={reviewPastedText}
          disabled={!pasted.trim()}
          className={`${form.go} mt-4 w-full`}
        >
          다음
        </button>
      </Modal>
      {problem ? (
        <p role="alert" className="mt-4 break-keep text-center text-[15px] text-urgent">
          {problem}
        </p>
      ) : null}
    </section>
  );
}
