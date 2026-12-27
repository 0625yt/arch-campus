"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Keeps what the student typed when the page reloads or they leave and come back in this tab.
 *
 * `key` must contain the owner's id so another account on the same browser never sees it; no key
 * means nothing is stored. `value` must be plain JSON (turn a Set into an array). `restore` gets
 * whatever was stored, so it has to tolerate missing fields.
 */
export function useSessionDraft<T>(
  key: string | undefined,
  value: T,
  restore: (saved: Partial<T>) => void,
) {
  const [readyKey, setReadyKey] = useState<string>();
  const restoreRef = useRef(restore);
  useEffect(() => {
    restoreRef.current = restore;
  });

  // Read after mount: the server renders the empty form, so the first client render must match it.
  useEffect(() => {
    if (!key) return;
    const saved = readSessionDraft<T>(key);
    if (saved) restoreRef.current(saved);
    setReadyKey(key);
  }, [key]);

  const json = JSON.stringify(value);
  useEffect(() => {
    // Writing before the stored draft was read would replace it with the empty form.
    if (!key || readyKey !== key) return;
    try {
      window.sessionStorage.setItem(key, json);
    } catch {
      // Storage full or blocked: the form itself still works.
    }
  }, [key, readyKey, json]);
}

export function readSessionDraft<T>(key: string): Partial<T> | null {
  try {
    const saved: unknown = JSON.parse(window.sessionStorage.getItem(key) ?? "null");
    return saved && typeof saved === "object" && !Array.isArray(saved)
      ? (saved as Partial<T>)
      : null;
  } catch {
    return null;
  }
}

/** For an explicit "start new": the next mount opens an empty form. */
export function clearSessionDraft(key: string | undefined) {
  if (!key) return;
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Storage blocked: nothing was kept.
  }
}

/** Draft key for one tool and one account; undefined until the account is known. */
export function draftKeyFor(ownerId: string | undefined, tool: string) {
  return ownerId ? `draft:${ownerId}:${tool}` : undefined;
}
