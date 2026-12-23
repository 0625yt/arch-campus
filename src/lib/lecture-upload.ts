"use client";

import { normalizeAudioMime } from "@/lib/audio-mime";
import type { TranscriptSegmentT } from "@/lib/lecture-recording";
import {
  clearDraft,
  deleteLectureAudio,
  saveLectureAudio,
  saveLecturePeaks,
} from "@/lib/lecture-store";
import { studentMessage } from "@/lib/student-error";

/**
 * One lecture upload at a time, kept outside React so it survives moving between pages.
 * The lectures page shows it as a card; every other dashboard page shows a strip on top.
 */
export interface LectureUploadInput {
  courseId: string;
  title: string;
  source: "record" | "upload";
  filename: string;
  mimeType: string;
  blob: Blob;
  durationSeconds: number;
  recordedAt: string;
  bookmarks: unknown[];
  live: TranscriptSegmentT[];
  peaks: number[];
  /** false when an existing transcript is used and no audio goes to the server. */
  uploadAudio: boolean;
  transcriptFile: boolean;
}

export type LectureUploadPhase = "saving" | "uploading" | "starting" | "done" | "failed";

export interface LectureUploadState {
  courseId: string;
  title: string;
  phase: LectureUploadPhase;
  uploadAudio: boolean;
  /** The audio is on the server; only starting the notes is left. */
  uploaded: boolean;
  loaded: number;
  total: number;
  /** Seconds left, once the speed is known. */
  etaSeconds: number | null;
  /** No bytes moved for a while. */
  stalled: boolean;
  error: string | null;
  /** Where to go once the server has it. */
  href: string | null;
}

interface CreatedLecture {
  id: string;
  upload: { signedUrl: string } | null;
  at: number;
}

interface Job {
  input: LectureUploadInput;
  created: CreatedLecture | null;
  uploaded: boolean;
  /** The start request went out, so the server may be working on it. */
  startSent: boolean;
  cancelled: boolean;
  xhr: XMLHttpRequest | null;
}

const STALL_MS = 15_000;
/** Supabase signed upload URLs last two hours; start over well before that. */
const SIGNED_URL_REUSE_MS = 90 * 60 * 1000;

let job: Job | null = null;
let state: LectureUploadState | null = null;
const listeners = new Set<() => void>();

export function subscribeLectureUpload(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export const getLectureUpload = (): LectureUploadState | null => state;
export const getServerLectureUpload = (): LectureUploadState | null => null;

function set(next: LectureUploadState | null) {
  state = next;
  for (const listener of listeners) listener();
}
function patch(next: Partial<LectureUploadState>) {
  if (state) set({ ...state, ...next });
}

export function isLectureUploadActive(s: LectureUploadState | null): boolean {
  return s?.phase === "saving" || s?.phase === "uploading" || s?.phase === "starting";
}

/** Average speed so far; hidden until there is enough to go on. */
export function estimateEta(loaded: number, total: number, elapsedMs: number): number | null {
  if (elapsedMs < 2000 || loaded <= 0 || loaded >= total) return null;
  return Math.ceil((total - loaded) / (loaded / (elapsedMs / 1000)));
}

async function requestJson(url: string, init: RequestInit) {
  const res = await fetch(url, init).catch(() => null);
  if (!res) throw new Error("네트워크가 끊겼어요. 연결을 확인하고 다시 시도해 주세요.");
  const data = await res.json().catch(() => null);
  return (data ?? { ok: false }) as { ok: boolean; error?: string; [key: string]: unknown };
}

/** The first try can reach storage even when its answer is lost; the retry then says "Duplicate". */
export function isAlreadyUploaded(status: number, body: string): boolean {
  return status === 409 || (status === 400 && /duplicate|already exists/i.test(body));
}

function putAudio(current: Job, url: string, type: string) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    current.xhr = xhr;
    const startedAt = performance.now();
    let movedAt = startedAt;
    const watch = setInterval(() => {
      const sending = Boolean(state && state.loaded < state.total);
      if (sending && performance.now() - movedAt > STALL_MS) patch({ stalled: true });
    }, 3000);
    const finish = (error?: Error) => {
      clearInterval(watch);
      current.xhr = null;
      if (error) reject(error);
      else resolve();
    };
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", type);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (e) => {
      if (!e.lengthComputable) return;
      movedAt = performance.now();
      patch({
        loaded: e.loaded,
        total: e.total,
        stalled: false,
        etaSeconds: estimateEta(e.loaded, e.total, movedAt - startedAt),
      });
    };
    xhr.onload = () => {
      const ok = xhr.status >= 200 && xhr.status < 300;
      if (ok || isAlreadyUploaded(xhr.status, xhr.responseText)) finish();
      else finish(new Error("녹음 파일을 올리지 못했어요. 다시 올려 주세요."));
    };
    xhr.onerror = () =>
      finish(new Error("올리는 중에 연결이 끊겼어요. 파일은 그대로 있으니 다시 올려 주세요."));
    xhr.onabort = () => finish(new Error("올리기를 멈췄어요."));
    xhr.send(current.input.blob);
  });
}

const warnBeforeLeaving = (event: BeforeUnloadEvent) => event.preventDefault();

let wakeLock: { release(): Promise<void> } | null = null;
async function keepAwake() {
  try {
    const nav = navigator as Navigator & {
      wakeLock?: { request(type: "screen"): Promise<{ release(): Promise<void> }> };
    };
    const lock = (await nav.wakeLock?.request("screen")) ?? null;
    if (!isLectureUploadActive(state)) await lock?.release();
    else wakeLock = lock;
  } catch {
    /* unsupported, or denied on low battery */
  }
}
const onVisible = () => {
  if (document.visibilityState === "visible") void keepAwake();
};

function guardPage(on: boolean) {
  if (on) {
    window.addEventListener("beforeunload", warnBeforeLeaving);
    document.addEventListener("visibilitychange", onVisible);
    void keepAwake();
    return;
  }
  window.removeEventListener("beforeunload", warnBeforeLeaving);
  document.removeEventListener("visibilitychange", onVisible);
  void wakeLock?.release().catch(() => undefined);
  wakeLock = null;
}

async function run(current: Job) {
  const { input } = current;
  const live = () => job === current && !current.cancelled;
  set({
    courseId: input.courseId,
    title: input.title,
    phase: "saving",
    uploadAudio: input.uploadAudio,
    uploaded: current.uploaded,
    loaded: current.uploaded ? input.blob.size : 0,
    total: input.blob.size,
    etaSeconds: null,
    stalled: false,
    error: null,
    href: null,
  });
  guardPage(true);
  try {
    if (!current.created) {
      const created = await requestJson("/api/lectures", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          courseId: input.courseId,
          title: input.title,
          source: input.source,
          filename: input.filename,
          mimeType: input.mimeType,
          sizeBytes: input.blob.size,
          durationSeconds: input.durationSeconds,
          recordedAt: input.recordedAt,
          bookmarks: input.bookmarks,
          uploadAudio: input.uploadAudio,
          ...(input.uploadAudio ? {} : { liveTranscript: input.live }),
          transcriptFile: input.transcriptFile,
          consent: true,
        }),
      });
      if (!created.ok) throw new Error(created.error ?? "녹음 정보를 저장하지 못했어요.");
      current.created = {
        id: created.id as string,
        upload: created.upload as CreatedLecture["upload"],
        at: Date.now(),
      };
      if (!live()) return void discard(current);
    }
    const { id, upload } = current.created;

    // A transcript file has no audio to keep on the device.
    let savedLocally = true;
    if (!input.transcriptFile) {
      savedLocally = await saveLectureAudio(id, input.blob)
        .then(() => true)
        .catch(() => false);
      await saveLecturePeaks(id, input.peaks).catch(() => undefined);
    }
    if (!live()) return void discard(current);

    if (input.uploadAudio && upload && !current.uploaded) {
      patch({ phase: "uploading" });
      await putAudio(
        current,
        upload.signedUrl,
        normalizeAudioMime(input.mimeType, input.filename) ?? "audio/webm",
      );
      current.uploaded = true;
      patch({ uploaded: true });
    }
    if (!live()) return void discard(current);

    patch({ phase: "starting", stalled: false, etaSeconds: null });
    current.startSent = true;
    const started = await requestJson(`/api/lectures/${id}/process`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    // The list hides a lecture until processing starts, so stay here and offer a retry.
    // The server answers ok when an earlier try already started it.
    if (!started.ok)
      throw new Error(started.error ?? "정리를 시작하지 못했어요. 다시 시도해 주세요.");
    // The draft is the only copy until it is saved here and the run starts. Only a recording (live or
    // recovered) is the draft; uploaded files leave it alone.
    if (input.source === "record" && savedLocally)
      await clearDraft(input.courseId).catch(() => undefined);
    if (job !== current) return;
    patch({ phase: "done", href: `/dashboard/study/${input.courseId}/lectures/${id}` });
    job = null;
  } catch (e) {
    if (!live()) return void discard(current);
    // The answer can be lost after the server started; ask before calling it a failure.
    if (current.created && current.startSent) {
      const { id } = current.created;
      if ((await serverStatus(id)) === "started" && job === current) {
        patch({
          phase: "done",
          stalled: false,
          href: `/dashboard/study/${input.courseId}/lectures/${id}`,
        });
        job = null;
        return;
      }
      if (!live()) return;
    }
    patch({
      phase: "failed",
      stalled: false,
      error: studentMessage(e, "정리를 시작하지 못했어요. 다시 시도해 주세요."),
    });
  } finally {
    if (!isLectureUploadActive(state)) guardPage(false);
  }
}

async function serverStatus(id: string): Promise<"started" | "waiting" | "unknown"> {
  const res = await requestJson(`/api/lectures/${id}`, { cache: "no-store" }).catch(() => null);
  const status = (res?.recording as { status?: string } | undefined)?.status;
  if (!res?.ok || !status) return "unknown";
  return status === "uploading" ? "waiting" : "started";
}

/**
 * Removes the server row and device copy of an upload the student gave up on. A lecture the
 * server already started (or cannot tell us about) is kept: its notes may be finished.
 */
async function discard(current: Job) {
  const id = current.created?.id;
  if (!id) return;
  const mayHaveStarted = current.startSent;
  current.created = null;
  if (mayHaveStarted && (await serverStatus(id)) !== "waiting") return;
  const removed = await requestJson(`/api/lectures/${id}`, { method: "DELETE" }).catch(() => null);
  if (removed?.ok) await deleteLectureAudio(id).catch(() => undefined);
}

/** false while another lecture is going up or waiting for a retry; it is never dropped silently. */
export function startLectureUpload(input: LectureUploadInput): boolean {
  if (job) return false;
  job = { input, created: null, uploaded: false, startSent: false, cancelled: false, xhr: null };
  void run(job);
  return true;
}

export function retryLectureUpload() {
  if (!job || state?.phase !== "failed") return;
  if (job.created && !job.uploaded && Date.now() - job.created.at > SIGNED_URL_REUSE_MS) {
    void discard({ ...job });
    job.created = null;
  }
  void run(job);
}

/** Stops a running upload or gives up a failed one. Nothing to cancel once processing starts. */
export function cancelLectureUpload() {
  const current = job;
  if (!current || state?.phase === "starting") return;
  const running = isLectureUploadActive(state);
  current.cancelled = true;
  job = null;
  set(null);
  guardPage(false);
  if (current.xhr) current.xhr.abort();
  else if (!running) void discard(current);
}

/** Hides the finished notice. */
export function dismissLectureUpload() {
  if (state?.phase === "done") set(null);
}
