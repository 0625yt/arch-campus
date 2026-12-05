"use client";

import { createStore, del, delMany, get, getMany, set, setMany } from "idb-keyval";
import type { LectureBookmarkT, TranscriptSegmentT } from "@/lib/lecture-recording";

/**
 * Device-side storage for lecture audio. The agreed policy keeps the original on the
 * recording device: the server copy is deleted once transcription finishes.
 *
 * - Draft: chunks saved every few seconds while recording so a closed tab, a crash or
 *   a dead battery never loses the lecture.
 * - Audio: the finished file keyed by recording id, used for playback.
 */
const store = typeof indexedDB === "undefined" ? null : createStore("arch-lectures", "audio");

export interface LectureDraft {
  courseId: string;
  startedAt: string;
  mimeType: string;
  chunks: Blob[];
  elapsedSeconds: number;
  bookmarks: LectureBookmarkT[];
  live: TranscriptSegmentT[];
  peaks?: number[];
}

const draftKey = (courseId: string) => `draft:${courseId}`;
const chunkKey = (courseId: string, index: number) => `draftchunk:${courseId}:${index}`;
const audioKey = (recordingId: string) => `audio:${recordingId}`;

type DraftMeta = Omit<LectureDraft, "chunks"> & { chunkCount: number };

/**
 * Writes only chunks not saved yet (each under its own key) plus small metadata,
 * so a long lecture does not rewrite tens of MB every few seconds.
 */
export async function saveDraft(draft: LectureDraft, savedChunks: number): Promise<number> {
  if (!store) return savedChunks;
  const fresh = draft.chunks.slice(savedChunks);
  if (fresh.length) {
    await setMany(
      fresh.map((chunk, i) => [chunkKey(draft.courseId, savedChunks + i), chunk]),
      store,
    );
  }
  const { chunks, ...rest } = draft;
  const meta: DraftMeta = { ...rest, chunkCount: chunks.length };
  await set(draftKey(draft.courseId), meta, store);
  return chunks.length;
}

export async function loadDraft(courseId: string): Promise<LectureDraft | null> {
  if (!store) return null;
  const meta = (await get(draftKey(courseId), store)) as DraftMeta | undefined;
  if (!meta) return null;
  const keys = Array.from({ length: meta.chunkCount }, (_, i) => chunkKey(courseId, i));
  const chunks = ((await getMany(keys, store)) as (Blob | undefined)[]).filter(
    (chunk): chunk is Blob => chunk instanceof Blob,
  );
  const { chunkCount: _count, ...rest } = meta;
  return { ...rest, chunks };
}

export async function clearDraft(courseId: string): Promise<void> {
  if (!store) return;
  const meta = (await get(draftKey(courseId), store)) as DraftMeta | undefined;
  await del(draftKey(courseId), store);
  if (meta?.chunkCount) {
    await delMany(
      Array.from({ length: meta.chunkCount }, (_, i) => chunkKey(courseId, i)),
      store,
    );
  }
}

export async function saveLectureAudio(recordingId: string, blob: Blob): Promise<void> {
  if (store) await set(audioKey(recordingId), blob, store);
}

export async function loadLectureAudio(recordingId: string): Promise<Blob | null> {
  if (!store) return null;
  return ((await get(audioKey(recordingId), store)) as Blob | undefined) ?? null;
}

export async function deleteLectureAudio(recordingId: string): Promise<void> {
  if (!store) return;
  await del(audioKey(recordingId), store);
  await del(peaksKey(recordingId), store);
}

const peaksKey = (recordingId: string) => `peaks:${recordingId}`;

export async function saveLecturePeaks(recordingId: string, peaks: number[]): Promise<void> {
  if (store && peaks.length) await set(peaksKey(recordingId), peaks, store);
}

export async function loadLecturePeaks(recordingId: string): Promise<number[] | null> {
  if (!store) return null;
  return ((await get(peaksKey(recordingId), store)) as number[] | undefined) ?? null;
}

/** Asks the browser not to evict our data under storage pressure (best effort). */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

export const LECTURE_CONSENT_KEY = "arch:lecture-recording-consent:v1";
