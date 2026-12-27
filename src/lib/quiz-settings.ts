/** The choices of the last quiz a student made in this browser. No typed text is kept here. */
const DIFFICULTIES = ["쉬움", "보통", "어려움"] as const;
const KINDS = ["multiple-choice", "short-answer", "essay"] as const;
const STYLES = ["classic", "paper"] as const;
const PAPER_MODES = ["mix", "weak", "new"] as const;

export interface QuizSettings {
  difficulty: (typeof DIFFICULTIES)[number];
  count: number;
  kinds: (typeof KINDS)[number][];
  style: (typeof STYLES)[number];
  paperMode: (typeof PAPER_MODES)[number];
}

const KEY = "arch.quiz-settings";
const COUNT_MAX = 50;

const pick = <T>(options: readonly T[], value: unknown): T | undefined =>
  options.find((option) => option === value);

/** Null unless every stored choice is still one the form offers. */
export function readQuizSettings(): QuizSettings | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Partial<
      Record<keyof QuizSettings, unknown>
    > | null;
    const difficulty = pick(DIFFICULTIES, saved?.difficulty);
    const style = pick(STYLES, saved?.style);
    const paperMode = pick(PAPER_MODES, saved?.paperMode);
    const chosen = Array.isArray(saved?.kinds) ? saved.kinds : [];
    const kinds = KINDS.filter((kind) => chosen.includes(kind));
    const count = saved?.count;
    if (!difficulty || !style || !paperMode || !kinds.length) return null;
    if (typeof count !== "number" || !Number.isInteger(count)) return null;
    if (count < 1 || count > COUNT_MAX) return null;
    return { difficulty, count, kinds, style, paperMode };
  } catch {
    return null;
  }
}

export function saveQuizSettings(settings: QuizSettings): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Storage blocked: the form opens with its usual defaults.
  }
}
