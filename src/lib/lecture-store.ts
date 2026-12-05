"use client";

import { createStore, del, get, set } from "idb-keyval";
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
const audioKey = (recordingId: string) => `audio:${recordingId}`;

export async function saveDraft(draft: LectureDraft): Promise<void> {
  if (store) await set(draftKey(draft.courseId), draft, store);
}

export async function loadDraft(courseId: string): Promise<LectureDraft | null> {
  if (!store) return null;
  return ((await get(draftKey(courseId), store)) as LectureDraft | undefined) ?? null;
}

export async function clearDraft(courseId: string): Promise<void> {
  if (store) await del(draftKey(courseId), store);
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
