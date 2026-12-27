import type { CourseGrade } from "@/lib/academic";

export type TargetGrade = "A+" | "A" | "B+" | "B";
export type GradeValues = {
  credits: string;
  grade: CourseGrade | "";
  targetGrade: TargetGrade | "";
};
export type SaveStatus = "idle" | "saving" | "saved" | "error";

/**
 * Autosave state per course id, kept outside React so it survives a row unmounting (term
 * switch). `unsaved` holds every edit the server has not confirmed: requests carry only those
 * fields, so an old row can never overwrite a field it did not touch, and a failed edit is
 * sent again with the next one instead of being dropped.
 */
type Queue = { running: boolean; unsaved: Partial<GradeValues> };
const queues = new Map<string, Queue>();
const listeners = new Map<string, (status: SaveStatus) => void>();
type SavedListener = (courseId: string, saved: Partial<GradeValues>) => void;
const savedListeners = new Set<SavedListener>();

/** Tells the gradebook on screen now, even when an earlier one started the request. */
export function onGradesSaved(listener: SavedListener) {
  savedListeners.add(listener);
  return () => {
    savedListeners.delete(listener);
  };
}

export function pendingGradeEdits(courseId: string): {
  values: Partial<GradeValues>;
  status: SaveStatus;
} {
  const queue = queues.get(courseId);
  if (!queue) return { values: {}, status: "idle" };
  return { values: queue.unsaved, status: queue.running ? "saving" : "error" };
}

export function onGradeSaveStatus(courseId: string, listener: (status: SaveStatus) => void) {
  listeners.set(courseId, listener);
  return () => {
    if (listeners.get(courseId) === listener) listeners.delete(courseId);
  };
}

/** True while an edit has not reached the server: leaving the site now would lose it. */
export function hasUnsavedGrades() {
  return queues.size > 0;
}

/** Adds `patch` to the unsaved edits and sends them, one request at a time. */
export async function saveGradeEdits(courseId: string, patch: Partial<GradeValues>) {
  const queue = queues.get(courseId) ?? { running: false, unsaved: {} };
  queues.set(courseId, queue);
  queue.unsaved = { ...queue.unsaved, ...patch };
  if (queue.running) return;
  queue.running = true;
  listeners.get(courseId)?.("saving");

  while (Object.keys(queue.unsaved).length > 0) {
    const sending = queue.unsaved;
    if (await send(courseId, sending)) {
      queue.unsaved = Object.fromEntries(
        Object.entries(queue.unsaved).filter(
          ([key, value]) => sending[key as keyof GradeValues] !== value,
        ),
      );
      for (const listener of savedListeners) listener(courseId, sending);
    } else if (queue.unsaved === sending) {
      // Failed and nothing changed meanwhile: keep the edits and let the student retry.
      queue.running = false;
      listeners.get(courseId)?.("error");
      return;
    }
  }
  queues.delete(courseId);
  listeners.get(courseId)?.("saved");
}

async function send(courseId: string, edits: Partial<GradeValues>): Promise<boolean> {
  try {
    const res = await fetch(`/api/courses/${courseId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...(edits.credits !== undefined && { credits: Number(edits.credits) }),
        ...(edits.grade !== undefined && { grade: edits.grade || null }),
        ...(edits.targetGrade !== undefined && { target_grade: edits.targetGrade || null }),
      }),
    });
    const result = (await res.json()) as { ok: boolean };
    return res.ok && result.ok;
  } catch {
    return false;
  }
}
