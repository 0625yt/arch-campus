"use client";

import { useEffect, useSyncExternalStore } from "react";
import {
  canGenerate,
  desktopProviders,
  getDesktopBridge,
  PROVIDER_LABELS,
  savedProvider,
} from "@/lib/desktop-bridge";
import { type OwnAiKind, type OwnAiTask, ownAiTasks, subscribeOwnAiTasks } from "./tasks";

export interface OwnAiState {
  /**
   * none: a browser. checking: the first answer from the app is still on its way. update: the app is too old to save results.
   * disconnected: no AI signed in on this PC. ready: can be used now.
   */
  status: "none" | "checking" | "update" | "disconnected" | "ready";
  label: string;
  /** The student's choice: their own AI (default) or ours. */
  preferred: boolean;
}

const ENABLED_KEY = "arch.own-ai.enabled";
const FRESH_MS = 60_000;
const INITIAL: OwnAiState = { status: "none", label: "", preferred: true };

let state = INITIAL;
let checkedAt = 0;
let checks = 0;
const listeners = new Set<() => void>();

function set(next: OwnAiState): void {
  state = next;
  for (const listener of listeners) listener();
}

export function ownAiState(): OwnAiState {
  return state;
}

function readPreference(): boolean {
  try {
    return window.localStorage.getItem(ENABLED_KEY) !== "0";
  } catch {
    return true;
  }
}

/** Asks the app again. Settings calls this after a sign-in or a change of AI. */
export async function refreshOwnAi(): Promise<void> {
  const bridge = getDesktopBridge();
  if (!bridge) return;
  if (checkedAt === 0) set({ ...state, preferred: readPreference() });
  checkedAt = Date.now();
  const check = ++checks;
  const provider = savedProvider(desktopProviders(bridge));
  const label = PROVIDER_LABELS[provider];
  if (!canGenerate(bridge)) {
    set({ ...state, label, status: "update" });
    return;
  }
  if (state.status === "none") set({ ...state, label, status: "checking" });
  const result = await bridge.ai.status(provider).catch(() => null);
  if (check !== checks) return;
  const ready = result?.ok && result.data.installed && result.data.loggedIn;
  // The student may have switched while the app was answering, so keep the current choice.
  set({ ...state, label, status: ready ? "ready" : "disconnected" });
}

export function preferOwnAi(preferred: boolean): void {
  try {
    window.localStorage.setItem(ENABLED_KEY, preferred ? "1" : "0");
  } catch {
    // Not saved; the choice still applies now.
  }
  set({ ...state, preferred });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useOwnAi(): OwnAiState & { active: boolean; checking: boolean } {
  const current = useSyncExternalStore(subscribe, ownAiState, () => INITIAL);
  useEffect(() => {
    if (Date.now() - checkedAt > FRESH_MS) void refreshOwnAi();
  }, []);
  return {
    ...current,
    active: current.status === "ready" && current.preferred,
    // Starting now would spend our AI although the student chose their own, so buttons wait.
    checking: current.status === "checking" && current.preferred,
  };
}

const NO_TASKS: OwnAiTask[] = [];

export function useOwnAiTasks(): OwnAiTask[] {
  return useSyncExternalStore(subscribeOwnAiTasks, ownAiTasks, () => NO_TASKS);
}

export function useOwnAiTask(kind: OwnAiKind, materialId: string): OwnAiTask | null {
  return (
    useOwnAiTasks().findLast((task) => task.kind === kind && task.materialId === materialId) ?? null
  );
}
