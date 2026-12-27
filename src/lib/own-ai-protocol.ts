/**
 * Contract between the server and a student's own AI on their PC.
 *
 * The client posts the task with every answer it has so far. The server either hands back
 * the prompts it still needs or checks the answers, stores the result and says it is done.
 * The server keeps no state in between and never calls a paid model for these tasks.
 */
export const OWN_AI_PROVIDERS = ["claude", "codex", "gemini"] as const;
export type OwnAiProvider = (typeof OWN_AI_PROVIDERS)[number];

export const OWN_AI_MAX_OUTPUT_CHARS = 200_000;
export const OWN_AI_MAX_OUTPUTS = 160;
/** The desktop app refuses longer prompts. */
export const OWN_AI_MAX_PROMPT_CHARS = 200_000;

export interface OwnAiRun {
  /** Changes whenever the prompt's source changes, so a stale answer is never reused. */
  id: string;
  prompt: string;
  tier: "light" | "standard";
  json: boolean;
}

export interface OwnAiPending {
  ok: true;
  done: false;
  runs: OwnAiRun[];
  progress: { done: number; total: number };
}

export interface OwnAiSummaryDone {
  ok: true;
  done: true;
}

export interface OwnAiQuizDone {
  ok: true;
  done: true;
  quizId: string;
  requested: number;
  generated: number;
}

export interface OwnAiChatDone {
  ok: true;
  done: true;
  body: string;
  citations: Array<{ page: number; quote: string }>;
}

export interface OwnAiFailure {
  ok: false;
  error: string;
  /** The AI's answers failed the checks: a retry must ask again instead of resending them. */
  discardOutputs?: boolean;
}

export type OwnAiStep<Done> = OwnAiPending | Done | OwnAiFailure;
