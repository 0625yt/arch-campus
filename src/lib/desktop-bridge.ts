/**
 * The arch-campus desktop app (desktop/) exposes window.archDesktop to our pages.
 * In a normal browser it is undefined. Shapes mirror desktop/src/main.cjs.
 */

export type DesktopStudyTask = "summarize" | "ask" | "quiz";

/** claude: Claude Code, codex: OpenAI Codex (ChatGPT sign-in), gemini: the student's Gemini API key. */
export type DesktopAiProvider = "claude" | "codex" | "gemini";

export type DesktopAiStatus =
  | { installed: false }
  | {
      installed: true;
      loggedIn: boolean;
      authMethod: string;
      /** Claude Code only: where an API key came from, e.g. "ANTHROPIC_API_KEY" or "apiKeyHelper". */
      apiKeySource?: string;
    };

export type DesktopResult<T> = { ok: true; data: T } | { ok: false; code: string; message: string };

export interface DesktopBridge {
  version: number;
  platform: string;
  /**
   * Features added after version 1. "generate": runs prompts our pages build.
   * "read-pdf": transcribes PDF page images with Claude Code.
   */
  capabilities?: string[];
  ai: {
    /** Missing on apps before 0.2: those run Claude only and ignore `provider`. */
    providers?: DesktopAiProvider[];
    status(provider?: DesktopAiProvider): Promise<DesktopResult<DesktopAiStatus>>;
    login(provider?: DesktopAiProvider): Promise<DesktopResult<{ started?: boolean }>>;
    run(input: {
      provider?: DesktopAiProvider;
      task: DesktopStudyTask;
      material: string;
      question?: string;
    }): Promise<DesktopResult<{ text: string; durationMs: number | null }>>;
    /**
     * Present when capabilities includes "read-pdf". Transcribes up to 10 JPEG page
     * images per call; `page` is the page number in the original PDF.
     */
    readPdf?(input: {
      pages: { page: number; image: Uint8Array }[];
      /** Haiku reads first; Sonnet re-reads weak pages. Defaults to Haiku. */
      model?: "haiku" | "sonnet";
    }): Promise<DesktopResult<{ text: string; durationMs: number | null }>>;
    /** kind "read-pdf" stops only a PDF read (older apps ignore it and stop any run). */
    cancel(input?: { kind?: "read-pdf" }): Promise<DesktopResult<null>>;
    /** Runs one complete prompt. Only when `capabilities` lists "generate". */
    generate?(input: {
      provider: DesktopAiProvider;
      tier: "light" | "standard";
      json: boolean;
      prompt: string;
    }): Promise<DesktopResult<{ text: string; durationMs: number | null }>>;
    openInstallGuide(provider?: DesktopAiProvider): Promise<DesktopResult<void>>;
    /** Opens the app's own key window. The key never reaches the page. */
    promptGeminiKey?(): Promise<DesktopResult<{ saved: boolean }>>;
    clearGeminiKey?(): Promise<DesktopResult<null>>;
    /** Experimental: writes the material into a study folder for the student's own Antigravity. */
    openStudyFolder?(input: {
      title?: string;
      material?: string;
    }): Promise<DesktopResult<{ materialFile: string | null }>>;
  };
}

/**
 * GPT runs the student's own Codex CLI with their ChatGPT sign-in. OpenAI has not
 * yet said in writing that a commercial app may do this, so it can be hidden here
 * in one line without a new desktop release.
 */
const CODEX_VISIBLE = true;

/** Gemini runs on the student's own AI Studio API key (owner's choice, 2026-12-11). */
const GEMINI_VISIBLE = true;

export const PROVIDER_LABELS: Record<DesktopAiProvider, string> = {
  claude: "Claude",
  codex: "ChatGPT",
  gemini: "Gemini",
};

/** The AIs this app can run, in the order we show them. */
export function desktopProviders(bridge: DesktopBridge): DesktopAiProvider[] {
  const offered = Array.isArray(bridge.ai.providers) ? bridge.ai.providers : ["claude"];
  return (["claude", "codex", "gemini"] as const).filter(
    (name) =>
      offered.includes(name) &&
      (name !== "codex" || CODEX_VISIBLE) &&
      (name !== "gemini" || GEMINI_VISIBLE),
  );
}

const PROVIDER_KEY = "arch.desktop-ai.provider";

export function savedProvider(offered: DesktopAiProvider[]): DesktopAiProvider {
  try {
    const saved = window.localStorage.getItem(PROVIDER_KEY);
    const match = offered.find((name) => name === saved);
    if (match) return match;
  } catch {
    // Storage blocked: fall through to the default.
  }
  return offered[0] ?? "claude";
}

export function saveProvider(next: DesktopAiProvider): void {
  try {
    window.localStorage.setItem(PROVIDER_KEY, next);
  } catch {
    // Not saved; the choice still applies now.
  }
}

/** The app can run our summary, quiz and chat prompts, not only the settings box. */
export function canGenerate(bridge: DesktopBridge): boolean {
  return Boolean(bridge.capabilities?.includes("generate") && bridge.ai.generate);
}

export function getDesktopBridge(): DesktopBridge | null {
  if (typeof window === "undefined") return null;
  const bridge = (window as unknown as { archDesktop?: DesktopBridge }).archDesktop;
  return bridge?.version === 1 && bridge.ai ? bridge : null;
}

export const DESKTOP_MATERIAL_LIMIT = 60_000;
