"use client";

import { Bookmark, FileAudio, FileText, Mic, Pause, Play, Square, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import {
  type FinishedRecording,
  liveTranscriptSupported,
  useLectureRecorder,
} from "@/lib/hooks/use-lecture-recorder";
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
  saveLectureAudio,
  saveLecturePeaks,
} from "@/lib/lecture-store";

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
    audio.preload = "metadata";
    audio.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(audio.duration) ? audio.duration : 0);
    };
    audio.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(0);
    };
    audio.src = url;
  });
}

function putWithProgress(url: string, blob: Blob, type: string, onProgress: (p: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", type);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new Error(`녹음 파일을 올리지 못했어요 (HTTP ${xhr.status}).`));
    xhr.onerror = () => reject(new Error("네트워크가 끊겨 녹음 파일을 올리지 못했어요."));
    xhr.send(blob);
  });
}

export function LectureRecorder({
  courseId,
  courseName,
  usage,
}: {
  courseId: string;
  courseName: string;
  usage: Usage;
}) {
  const router = useRouter();
  const recorder = useLectureRecorder(courseId);
  const [consented, setConsented] = useState<boolean | null>(null);
  const [agree, setAgree] = useState([false, false, false]);
  const [liveOn, setLiveOn] = useState(false);
  const [liveSupported, setLiveSupported] = useState(false);
  const [memo, setMemo] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);
  const [draftInfo, setDraftInfo] = useState<{ seconds: number } | null>(null);
  const [title, setTitle] = useState("");
  const [mode, setMode] = useState<"gemini" | "live">("gemini");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLInputElement>(null);
  const memoId = useId();
  const titleId = useId();

  useEffect(() => {
    setConsented(localStorage.getItem(LECTURE_CONSENT_KEY) === "yes");
    const supported = liveTranscriptSupported();
    setLiveSupported(supported);
    // Phones usually cannot share the microphone between recording and recognition.
    setLiveOn(supported && !/Android|iPhone|iPad/i.test(navigator.userAgent));
    loadDraft(courseId)
      .then((draft) => {
        if (draft?.chunks.length) setDraftInfo({ seconds: draft.elapsedSeconds });
      })
      .catch(() => undefined);
  }, [courseId]);

  function review(next: Pending) {
    setPending(next);
    setTitle(defaultTitle(courseName, next.startedAt));
    const minutes = Math.ceil(next.durationSeconds / 60);
    const tooLong =
      minutes > usage.remainingMinutes || next.durationSeconds > LECTURE_TRANSCRIBE_MAX_SECONDS;
    setMode(tooLong && next.live.length ? "live" : "gemini");
  }

  async function recoverDraft() {
    const draft = await loadDraft(courseId);
    if (!draft?.chunks.length) return setDraftInfo(null);
    const blob = new Blob(draft.chunks, { type: draft.mimeType });
    setDraftInfo(null);
    review({
      blob,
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
    await clearDraft(courseId);
    setDraftInfo(null);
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
    review({ ...finished, filename: "recording", source: "record" });
  }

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
    const parsed = parseTranscriptFile(decodeTranscriptBytes(await file.arrayBuffer()));
    if (!parsed.segments.length) return setError("파일에서 받아쓴 글을 찾지 못했어요.");
    if (parsed.truncated) {
      return setError("받아쓴 글이 너무 길어요. 강의 하나씩 나눠서 올려 주세요.");
    }
    setPending({
      blob: file,
      mimeType: "text/plain",
      filename: file.name,
      durationSeconds: parsed.durationSeconds,
      startedAt: new Date(file.lastModified || Date.now()).toISOString(),
      source: "upload",
      bookmarks: [],
      live: parsed.segments,
      peaks: [],
      transcript: { timed: parsed.timed },
    });
    setMode("live");
    setTitle(file.name.replace(/\.[^.]+$/, "").slice(0, 120));
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (isTranscriptFile(file.name, file.type)) return onTranscriptFile(file);
    setError(null);
    const mime = normalizeAudioMime(file.type, file.name);
    const durationSeconds = await readAudioDuration(file);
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

  async function submit() {
    if (!pending) return;
    setError(null);
    const transcriptFile = Boolean(pending.transcript);
    const uploadAudio = !transcriptFile && mode === "gemini";
    try {
      setBusy("녹음 정보를 저장하는 중");
      const created = await fetch("/api/lectures", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          courseId,
          title: title.trim() || defaultTitle(courseName, pending.startedAt),
          source: pending.source,
          filename: pending.filename,
          mimeType: pending.mimeType,
          sizeBytes: pending.blob.size,
          durationSeconds: pending.durationSeconds,
          recordedAt: pending.startedAt,
          bookmarks: pending.bookmarks,
          uploadAudio,
          ...(uploadAudio ? {} : { liveTranscript: pending.live }),
          transcriptFile,
          consent: true,
        }),
      }).then((r) => r.json());
      if (!created.ok) throw new Error(created.error ?? "녹음 정보를 저장하지 못했어요.");

      // A transcript file has no audio to keep on the device.
      const savedLocally = transcriptFile
        ? true
        : await saveLectureAudio(created.id, pending.blob)
            .then(() => true)
            .catch(() => false);
      if (!transcriptFile) await saveLecturePeaks(created.id, pending.peaks).catch(() => undefined);
      if (uploadAudio && created.upload) {
        await putWithProgress(
          created.upload.signedUrl,
          pending.blob,
          normalizeAudioMime(pending.mimeType, pending.filename) ?? "audio/webm",
          (p) => setBusy(`녹음 파일 올리는 중 ${Math.round(p * 100)}%`),
        );
      }
      setBusy("정리를 시작하는 중");
      const started = await fetch(`/api/lectures/${created.id}/process`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      }).then((r) => r.json());
      // The draft is the only copy until the device save or the server run succeeds.
      // Only a recording (live or recovered) is the draft; uploaded files leave it alone.
      if (pending.source === "record" && (savedLocally || started.ok)) {
        await clearDraft(courseId).catch(() => undefined);
      }
      if (!started.ok) {
        // The recording is saved; the detail page lets the user retry.
        router.push(`/dashboard/study/${courseId}/lectures/${created.id}?notice=retry`);
        return;
      }
      router.push(`/dashboard/study/${courseId}/lectures/${created.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "정리를 시작하지 못했어요.");
      setBusy(null);
    }
  }

  const recording = recorder.state === "recording" || recorder.state === "paused";

  if (consented === false) {
    const items = [
      "교수님께 녹음 허락을 받았거나, 학교·수업 규정상 녹음이 허용된 수업이에요.",
      "녹음과 받아쓰기는 나만 복습용으로 쓰고, 다른 사람에게 공유하거나 올리지 않아요.",
      "다른 학생의 목소리가 담길 수 있어요. 질문한 학생의 이름 같은 개인정보는 정리에서 가려요.",
    ];
    return (
      <section
        className="rounded-xl border border-line bg-bg p-5 sm:p-6"
        aria-labelledby={`${titleId}-consent`}
      >
        <h2 id={`${titleId}-consent`} className="text-base font-semibold text-fg">
          녹음 전에 확인해 주세요
        </h2>
        <p className="mt-1 text-sm text-fg-muted">
          강의 내용은 교수님의 저작물이에요. 개인 복습 목적일 때만 녹음해 주세요.
        </p>
        <ul className="mt-4 space-y-2">
          {items.map((text, i) => (
            <li key={text}>
              <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-line px-3 py-2.5 text-sm text-fg hover:bg-surface">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 accent-[var(--color-accent)]"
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
          className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-on-accent disabled:cursor-not-allowed disabled:bg-fg-disabled"
        >
          동의하고 계속하기
        </button>
      </section>
    );
  }

  if (pending) {
    const minutes = Math.ceil(pending.durationSeconds / 60);
    // Paid transcription takes one window per file; longer drafts use their live transcript.
    const overLimit =
      minutes > usage.remainingMinutes || pending.durationSeconds > LECTURE_TRANSCRIBE_MAX_SECONDS;
    return (
      <section
        className="rounded-xl border border-line bg-bg p-5 sm:p-6"
        aria-label="녹음 정리 준비"
      >
        <p className="text-sm text-fg-muted">
          {pending.transcript
            ? `받아쓴 글 ${pending.live.length}문장`
            : pending.source === "record"
              ? "녹음 완료"
              : "파일 선택됨"}{" "}
          · {pending.transcript && !pending.transcript.timed ? "약 " : ""}
          {formatClock(pending.durationSeconds)}
          {pending.bookmarks.length ? ` · 중요 표시 ${pending.bookmarks.length}개` : ""}
        </p>
        <label htmlFor={titleId} className="mt-4 block text-sm font-medium text-fg">
          제목
        </label>
        <input
          id={titleId}
          value={title}
          maxLength={120}
          onChange={(e) => setTitle(e.target.value)}
          className="mt-1.5 min-h-11 w-full rounded-lg border border-line-strong bg-bg px-3 text-sm text-fg focus:border-accent focus:outline-none"
        />
        {pending.transcript ? (
          <p className="mt-5 rounded-lg bg-surface px-3 py-2.5 text-sm text-fg">
            받아쓴 글로 바로 정리해요. 이번 달 받아쓰기 시간은 쓰지 않아요.
            {pending.transcript.timed
              ? ""
              : " 파일에 시간 표시가 없어서 강의 시각은 글 길이로 어림했어요."}
          </p>
        ) : (
          <fieldset className="mt-5">
            <legend className="text-sm font-medium text-fg">받아쓰기 방식</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <label className="flex cursor-pointer gap-3 rounded-lg border border-line p-3 has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60">
                <input
                  type="radio"
                  name="mode"
                  className="mt-1 accent-[var(--color-accent)]"
                  checked={mode === "gemini"}
                  disabled={overLimit}
                  onChange={() => setMode("gemini")}
                />
                <span className="text-sm">
                  <strong className="block font-semibold text-fg">정확한 받아쓰기</strong>
                  <span className="text-fg-muted">
                    이번 달 {usage.remainingMinutes}분 남음 · 이 녹음 {minutes}분
                    {pending.durationSeconds > LECTURE_TRANSCRIBE_MAX_SECONDS
                      ? " · 1시간이 넘어 쓸 수 없어요"
                      : overLimit
                        ? " · 남은 시간이 부족해요"
                        : ""}
                  </span>
                </span>
              </label>
              {IN_APP_RECORDING || pending.live.length > 0 ? (
                <label className="flex cursor-pointer gap-3 rounded-lg border border-line p-3 has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60">
                  <input
                    type="radio"
                    name="mode"
                    className="mt-1 accent-[var(--color-accent)]"
                    checked={mode === "live"}
                    disabled={pending.live.length === 0}
                    onChange={() => setMode("live")}
                  />
                  <span className="text-sm">
                    <strong className="block font-semibold text-fg">실시간 받아쓰기로 정리</strong>
                    <span className="text-fg-muted">
                      {pending.live.length
                        ? `무료 · 녹음 중 받아쓴 ${pending.live.length}문장 사용 · 정확도는 낮아요`
                        : "녹음할 때 실시간 받아쓰기를 켠 경우에만 쓸 수 있어요"}
                    </span>
                  </span>
                </label>
              ) : null}
            </div>
          </fieldset>
        )}
        {pending.transcript ? null : (
          <p className="mt-3 text-xs text-fg-muted">
            녹음 원본은 이 기기에 저장돼요. 서버에 올린 사본은 받아쓰기가 끝나면 바로 지워요.
          </p>
        )}
        {error ? (
          <p role="alert" className="mt-3 text-sm text-urgent">
            {error}
          </p>
        ) : null}
        <div className="mt-5 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={submit}
            disabled={Boolean(busy) || (!pending.transcript && mode === "gemini" && overLimit)}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-on-accent disabled:cursor-not-allowed disabled:bg-fg-disabled"
          >
            {busy ?? (pending.transcript ? "정리하기" : "받아쓰고 정리하기")}
          </button>
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={async () => {
              const wasRecording = pending.source === "record";
              setPending(null);
              // Resetting the recorder clears the saved draft; an uploaded file is not it.
              if (wasRecording) await recorder.reset();
            }}
            className="inline-flex min-h-11 items-center rounded-lg border border-line-strong px-4 text-sm text-fg hover:bg-surface"
          >
            버리기
          </button>
        </div>
      </section>
    );
  }

  const fileInputs = (
    <>
      <input
        ref={fileRef}
        type="file"
        accept="audio/*,.m4a,.mp3,.wav,.webm,.ogg,.aac,.flac"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          void onFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <input
        ref={textRef}
        type="file"
        accept=".txt,.srt,.vtt,text/plain"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          void onTranscriptFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </>
  );

  if (!IN_APP_RECORDING && !recording) {
    return (
      <section
        className="rounded-xl border border-line bg-bg p-5 sm:p-6"
        aria-label="강의 녹음 올리기"
      >
        {draftInfo ? (
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl bg-warn-soft px-3 py-2.5 text-sm text-fg">
            <span className="mr-auto">
              정리하지 않은 녹음이 있어요 ({formatClock(draftInfo.seconds)})
            </span>
            <button
              type="button"
              onClick={recoverDraft}
              className="min-h-11 rounded-md px-3 font-semibold text-accent"
            >
              이어서 정리
            </button>
            <button
              type="button"
              onClick={discardDraft}
              className="min-h-11 rounded-md px-3 text-fg-muted"
            >
              지우기
            </button>
          </div>
        ) : null}
        <h2 className="text-base font-semibold text-fg">녹음한 강의 올리기</h2>
        <p className="mt-1 break-keep text-sm text-fg-muted">
          휴대폰 녹음 앱이나 클로바노트로 녹음한 걸 올리면 요약·강조 포인트·자료 연결로 정리해요.
        </p>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => textRef.current?.click()}
            className="flex min-h-11 items-start gap-3 rounded-lg border border-line-strong p-3 text-left hover:bg-surface"
          >
            <FileText size={20} className="mt-0.5 shrink-0 text-accent" aria-hidden />
            <span className="text-sm">
              <strong className="block font-semibold text-fg">받아쓴 글 올리기</strong>
              <span className="text-fg-muted">txt·srt·vtt 파일 · 받아쓰기 시간을 쓰지 않아요</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex min-h-11 items-start gap-3 rounded-lg border border-line-strong p-3 text-left hover:bg-surface"
          >
            <FileAudio size={20} className="mt-0.5 shrink-0 text-accent" aria-hidden />
            <span className="text-sm">
              <strong className="block font-semibold text-fg">녹음 파일 올리기</strong>
              <span className="text-fg-muted">
                m4a·mp3 등 최대 {LECTURE_MAX_BYTES / 1024 / 1024}MB · 이번 달{" "}
                {usage.remainingMinutes}분 남음
              </span>
            </span>
          </button>
        </div>
        <p className="mt-3 break-keep text-xs text-fg-muted">
          클로바노트는 노트 메뉴의 &apos;텍스트 내보내기&apos;로 txt를 받을 수 있어요. 교수님께
          허락받은 수업만, 나만 복습용으로 써 주세요.
        </p>
        {fileInputs}
        {error ? (
          <p role="alert" className="mt-3 text-sm text-urgent">
            {error}
          </p>
        ) : null}
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-line bg-bg p-5 sm:p-6" aria-label="강의 녹음">
      {draftInfo ? (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl bg-warn-soft px-3 py-2.5 text-sm text-fg">
          <span className="mr-auto">
            정리하지 않은 녹음이 있어요 ({formatClock(draftInfo.seconds)})
          </span>
          <button
            type="button"
            onClick={recoverDraft}
            className="min-h-11 rounded-md px-3 font-semibold text-accent"
          >
            이어서 정리
          </button>
          <button
            type="button"
            onClick={discardDraft}
            className="min-h-11 rounded-md px-3 text-fg-muted"
          >
            지우기
          </button>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-4">
        <div className="min-w-0 flex-1">
          <p
            className="font-mono text-3xl font-semibold tabular-nums text-fg sm:text-4xl"
            aria-live="off"
          >
            {formatClock(recorder.elapsed)}
          </p>
          <p className="mt-1 break-keep text-sm text-fg-muted">
            {recorder.state === "recording" &&
            recorder.elapsed >= LECTURE_TRANSCRIBE_MAX_SECONDS - 5 * 60
              ? `${Math.max(1, Math.ceil((LECTURE_TRANSCRIBE_MAX_SECONDS - recorder.elapsed) / 60))}분 뒤 1시간이 되면 녹음이 자동으로 멈춰요`
              : recorder.state === "recording"
                ? "녹음 중 · 화면이 꺼지지 않게 유지해요"
                : recorder.state === "paused"
                  ? "일시정지"
                  : "수업이 시작되면 녹음을 눌러 주세요"}
          </p>
          <div
            className="mt-3 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-surface-strong"
            aria-hidden
          >
            <div
              className="h-full rounded-full bg-accent transition-[width] duration-100"
              style={{ width: `${Math.round(recorder.level * 100)}%` }}
            />
          </div>
        </div>
        <div className="flex items-center gap-2">
          {recording ? (
            <>
              <button
                type="button"
                onClick={recorder.state === "paused" ? recorder.resume : recorder.pause}
                className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-line-strong text-fg hover:bg-surface"
                aria-label={recorder.state === "paused" ? "이어서 녹음" : "일시정지"}
              >
                {recorder.state === "paused" ? (
                  <Play size={20} aria-hidden />
                ) : (
                  <Pause size={20} aria-hidden />
                )}
              </button>
              <button
                type="button"
                onClick={stopRecording}
                className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-urgent text-white hover:bg-urgent-strong"
                aria-label="녹음 끝내기"
              >
                <Square size={20} fill="currentColor" aria-hidden />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={startRecording}
              disabled={recorder.state === "starting" || consented === null}
              className="inline-flex h-14 items-center gap-2 rounded-full bg-urgent px-6 text-base font-semibold text-white hover:bg-urgent-strong disabled:opacity-60"
            >
              <Mic size={20} aria-hidden /> 녹음
            </button>
          )}
        </div>
      </div>

      {recording ? (
        <div className="mt-5 space-y-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => recorder.mark("important")}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-accent px-4 text-sm font-semibold text-accent hover:bg-accent-soft"
            >
              <Bookmark size={16} aria-hidden /> 지금 중요
            </button>
            <form
              className="flex w-full min-w-0 gap-2 sm:w-auto sm:flex-1"
              onSubmit={(e) => {
                e.preventDefault();
                if (!memo.trim()) return;
                recorder.mark("memo", memo.trim());
                setMemo("");
              }}
            >
              <label htmlFor={memoId} className="sr-only">
                지금 시각 메모
              </label>
              <input
                id={memoId}
                value={memo}
                maxLength={300}
                onChange={(e) => setMemo(e.target.value)}
                placeholder="지금 시각에 메모 남기기"
                className="min-h-11 min-w-0 flex-1 rounded-lg border border-line-strong bg-bg px-3 text-sm focus:border-accent focus:outline-none"
              />
              <button
                type="submit"
                className="min-h-11 rounded-lg border border-line-strong px-3 text-sm text-fg hover:bg-surface"
              >
                남기기
              </button>
            </form>
          </div>
          {recorder.bookmarks.length ? (
            <ol className="flex flex-wrap gap-1.5 text-xs text-fg-muted">
              {recorder.bookmarks.slice(-6).map((b) => (
                <li
                  key={`${b.at}-${b.kind}-${b.note}`}
                  className="rounded-md bg-surface-strong px-2 py-1"
                >
                  {formatClock(b.at)} {b.kind === "important" ? "중요" : b.note}
                </li>
              ))}
            </ol>
          ) : null}
          {liveOn ? (
            <div
              className="max-h-40 overflow-y-auto rounded-lg bg-surface px-3 py-2 text-sm text-fg"
              aria-live="polite"
            >
              {recorder.liveLines.slice(-4).map((line) => (
                <p key={`${line.start}-${line.text}`}>
                  <span className="mr-2 font-mono text-xs text-fg-subtle">
                    {formatClock(line.start)}
                  </span>
                  {line.text}
                </p>
              ))}
              {recorder.interim ? <p className="text-fg-subtle">{recorder.interim}</p> : null}
              {!recorder.liveLines.length && !recorder.interim ? (
                <p className="text-fg-subtle">실시간 받아쓰기가 여기에 보여요</p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line pt-4">
          {liveSupported ? (
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-fg">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[var(--color-accent)]"
                checked={liveOn}
                onChange={(e) => setLiveOn(e.target.checked)}
              />
              무료 실시간 받아쓰기도 함께
            </label>
          ) : null}
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-accent"
          >
            <Upload size={16} aria-hidden /> 녹음 파일 올리기
          </button>
          <button
            type="button"
            onClick={() => textRef.current?.click()}
            className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-accent"
          >
            <FileText size={16} aria-hidden /> 받아쓴 글 올리기
          </button>
          {fileInputs}
          <span className="flex items-center gap-1.5 text-xs text-fg-muted">
            <FileAudio size={14} aria-hidden /> 클로바노트·음성 메모 파일 · 최대{" "}
            {LECTURE_MAX_BYTES / 1024 / 1024}MB
          </span>
        </div>
      )}

      {recorder.error || error ? (
        <p role="alert" className="mt-3 text-sm text-urgent">
          {recorder.error ?? error}
        </p>
      ) : null}
    </section>
  );
}
