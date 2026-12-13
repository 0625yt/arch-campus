/**
 * The arch-campus desktop app (desktop/) exposes window.archDesktop to our pages.
 * In a normal browser it is undefined. Shapes mirror desktop/src/main.cjs.
 */

export type DesktopStudyTask = "summarize" | "ask" | "quiz";

/** claude: Claude Code, codex: OpenAI Codex (ChatGPT sign-in), gemini: the student's Gemini API key. */
export type DesktopAiProvider = "claude" | "codex" | "gemini";

export type DesktopAiStatus =
  | { installed: false }
  | { installed: true; loggedIn: boolean; authMethod: string };

export type DesktopResult<T> = { ok: true; data: T } | { ok: false; code: string; message: string };

export interface DesktopBridge {
  version: number;
  platform: string;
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
    cancel(): Promise<DesktopResult<null>>;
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

/** The AIs this app can run, in the order we show them. */
export function desktopProviders(bridge: DesktopBridge): DesktopAiProvider[] {
  const offered = Array.isArray(bridge.ai.providers) ? bridge.ai.providers : ["claude"];
  return (["claude", "codex", "gemini"] as const).filter((name) => offered.includes(name));
}

export function getDesktopBridge(): DesktopBridge | null {
  if (typeof window === "undefined") return null;
  const bridge = (window as unknown as { archDesktop?: DesktopBridge }).archDesktop;
  return bridge?.version === 1 && bridge.ai ? bridge : null;
}

/** Where the installer lives once a release is published. Unset means not yet. */
export const DESKTOP_DOWNLOAD_URL = process.env.NEXT_PUBLIC_DESKTOP_DOWNLOAD_URL || null;

export const DESKTOP_MATERIAL_LIMIT = 60_000;
