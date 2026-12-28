import { kstDateKey } from "@/lib/kst";

/**
 * The answers of an unfinished quiz, kept on this device so closing the tab loses nothing.
 * Cleared when the result shows. Storage can be blocked or full: solving goes on without it.
 */
export interface QuizDraft<Grade = unknown> {
  mode?: "practice" | "exam";
  submissionId?: string;
  shownHints?: Record<number, boolean>;
  answers: Record<number, string>;
  flagged: Record<number, boolean>;
  stepResults: Record<number, Grade>;
  stepIndex: number;
  /** Time spent so far. The time away from the quiz does not count. */
  elapsedMs: number;
  /** Exam mode's time limit. */
  limitMinutes?: number | null;
  attemptId?: string | null;
}

const PREFIX = "arch-quiz-draft:";
const KEEP_MS = 14 * 86_400_000;

type Stored = QuizDraft & { savedAt: number };

function parse(raw: string | null): Stored | null {
  try {
    const value = JSON.parse(raw ?? "null") as Stored | null;
    return value &&
      typeof value === "object" &&
      typeof value.savedAt === "number" &&
      value.answers &&
      value.stepResults
      ? value
      : null;
  } catch {
    return null;
  }
}

/**
 * `keep`: an ordinary quiz stays for two weeks. A review session is only good on its own day:
 * tomorrow the same questions are a new review, not one already answered.
 */
export function readDraft<Grade>(
  key: string,
  keep: boolean,
  now = Date.now(),
): QuizDraft<Grade> | null {
  if (typeof window === "undefined") return null;
  try {
    const storage = window.localStorage;
    for (const name of Object.keys(storage)) {
      if (!name.startsWith(PREFIX)) continue;
      const saved = parse(storage.getItem(name));
      if (!saved || now - saved.savedAt > KEEP_MS) storage.removeItem(name);
    }
    const draft = parse(storage.getItem(key));
    if (!draft || (!keep && kstDateKey(draft.savedAt) !== kstDateKey(now))) return null;
    return draft as QuizDraft<Grade>;
  } catch {
    return null;
  }
}

export function writeDraft(key: string, draft: QuizDraft): void {
  try {
    window.localStorage.setItem(key, JSON.stringify({ ...draft, savedAt: Date.now() }));
  } catch {
    // Full or private mode.
  }
}

export function clearDraft(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Blocked storage has nothing to clear.
  }
}

/**
 * The part of a draft that belongs to these questions, opened at the first one not graded
 * yet, or null when nothing of it is left. The attempt carries on only when one of its
 * graded answers is still here, so finished questions do not join the next result.
 */
export function draftForQuestions<Grade>(
  draft: QuizDraft<Grade>,
  questionIds: number[],
): QuizDraft<Grade> | null {
  const ids = new Set(questionIds.map(String));
  const only = <T>(record: Record<number, T> | undefined): Record<number, T> =>
    Object.fromEntries(Object.entries(record ?? {}).filter(([id]) => ids.has(id)));
  const answers = only(draft.answers);
  if (Object.keys(answers).length === 0) return null;
  const stepResults = only(draft.stepResults);
  const next = questionIds.findIndex((id) => !(id in stepResults));
  return {
    ...draft,
    answers,
    flagged: only(draft.flagged),
    shownHints: only(draft.shownHints),
    stepResults,
    stepIndex: next === -1 ? questionIds.length - 1 : next,
    attemptId: Object.keys(stepResults).length > 0 ? draft.attemptId : null,
  };
}
