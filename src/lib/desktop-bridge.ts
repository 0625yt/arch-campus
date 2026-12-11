/**
 * The arch-campus desktop app (desktop/) exposes window.archDesktop to our pages.
 * In a normal browser it is undefined. Shapes mirror desktop/src/main.cjs.
 */

export type DesktopStudyTask = "summarize" | "ask" | "quiz";

export type DesktopAiStatus =
  | { installed: false }
  | { installed: true; loggedIn: boolean; authMethod: string };

export type DesktopResult<T> = { ok: true; data: T } | { ok: false; code: string; message: string };

export interface DesktopBridge {
  version: number;
  platform: string;
  /** Missing on app builds before PDF reading (0.1.4 and earlier). */
  capabilities?: string[];
  ai: {
    status(): Promise<DesktopResult<DesktopAiStatus>>;
    login(): Promise<DesktopResult<{ pid?: number }>>;
    run(input: {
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
    openInstallGuide(): Promise<DesktopResult<void>>;
  };
}

export function getDesktopBridge(): DesktopBridge | null {
  if (typeof window === "undefined") return null;
  const bridge = (window as unknown as { archDesktop?: DesktopBridge }).archDesktop;
  return bridge?.version === 1 && bridge.ai ? bridge : null;
}

/** Where the installer lives once a release is published. Unset means not yet. */
export const DESKTOP_DOWNLOAD_URL = process.env.NEXT_PUBLIC_DESKTOP_DOWNLOAD_URL || null;

export const DESKTOP_MATERIAL_LIMIT = 60_000;
