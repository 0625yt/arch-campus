"use client";

import { useEffect, useRef, useState } from "react";
import {
  loadAssignmentState,
  syncAssignmentState,
} from "@/app/dashboard/tools/assignment/assignment-storage";
import { ownWordsStorageKey, ownWordsSyncId } from "@/lib/own-words";

type OwnWordsSnapshot = { text: string; version: number };

/** Where a rewrite is kept: this device (`key`) and the student's account (`syncId`). */
export type OwnWordsStore = { key: string; syncId: string; title: string };

function readLocal(key: string): OwnWordsSnapshot | null {
  const raw = localStorage.getItem(key);
  if (raw === null) return null;
  try {
    const data = JSON.parse(raw);
    if (data && typeof data.text === "string")
      return { text: data.text, version: Number(data.version) || 0 };
  } catch {
    // Older entries kept the text alone.
  }
  return { text: raw, version: 0 };
}

/**
 * The student's own rewrite of an AI draft (CLAUDE.md §4 guard 3). `text` is null until the
 * student starts rewriting. With a store the rewrite is kept on this device and in the
 * student's account, so it survives a reload, another device, and reopening the same result
 * from the wizard, a saved conversation job or the history page.
 */
export function useOwnWords(store?: OwnWordsStore) {
  const [text, setText] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [activation, setActivation] = useState(0);
  const pending = useRef<OwnWordsSnapshot | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const key = store?.key;
  const syncId = store?.syncId;
  const title = store?.title ?? "";

  // biome-ignore lint/correctness/useExhaustiveDependencies: The title only labels saved copies.
  useEffect(() => {
    setText(null);
    setStatus("");
    if (!key || !syncId) return;
    let cancelled = false;
    const flush = () => {
      const next = pending.current;
      if (!next) return;
      void syncAssignmentState("drafts", {
        id: syncId,
        title: title.slice(0, 180),
        version: next.version,
        snapshot: next,
      }).then((result) => {
        if (cancelled || pending.current !== next) return;
        if (result === "saved") pending.current = null;
        setStatus(
          result === "saved"
            ? "계정에 저장했어요."
            : "이 기기에 저장했어요. 계정 연결을 확인해 주세요.",
        );
      });
    };
    async function restore() {
      let local: OwnWordsSnapshot | null = null;
      try {
        local = readLocal(key as string);
      } catch {
        // Storage can be blocked (private mode); the account copy still loads.
      }
      const remote = await loadAssignmentState<{ snapshot: OwnWordsSnapshot } | null>(
        "drafts",
        syncId,
      ).catch(() => undefined);
      if (cancelled) return;
      const remoteCopy =
        remote && typeof remote.snapshot?.text === "string" ? remote.snapshot : null;
      const best =
        remoteCopy && (!local || remoteCopy.version >= local.version) ? remoteCopy : local;
      if (!best) return;
      setText(best.text);
      setStatus("저장해 둔 고친 글을 불러왔어요.");
      if (best === local && remote !== undefined && local.version > (remoteCopy?.version ?? -1)) {
        pending.current = { ...local, version: local.version || Date.now() };
        flush();
      }
    }
    void restore();
    window.addEventListener("online", flush);
    window.addEventListener("pagehide", flush);
    return () => {
      cancelled = true;
      clearTimeout(timer.current);
      flush();
      window.removeEventListener("online", flush);
      window.removeEventListener("pagehide", flush);
    };
  }, [key, syncId]);

  function update(value: string) {
    setText(value);
    if (!key || !syncId) return;
    const snapshot = { text: value, version: Date.now() };
    try {
      localStorage.setItem(key, JSON.stringify(snapshot));
      setStatus("이 기기에 저장했어요.");
    } catch {
      setStatus("이 기기에 저장하지 못했어요. 고친 글을 복사해 두세요.");
    }
    pending.current = snapshot;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const next = pending.current;
      if (!next) return;
      void syncAssignmentState("drafts", {
        id: syncId,
        title: title.slice(0, 180),
        version: next.version,
        snapshot: next,
      }).then((result) => {
        if (pending.current !== next) return;
        if (result === "saved") pending.current = null;
        setStatus(
          result === "saved"
            ? "계정에 저장했어요."
            : "이 기기에 저장했어요. 계정 연결을 확인해 주세요.",
        );
      });
    }, 1200);
  }

  /** Opens the editor (seeded with the draft the first time) and moves the cursor into it. */
  function start(seed: string) {
    setText((current) => current ?? seed);
    setActivation((count) => count + 1);
  }

  return { text, update, start, activation, status };
}

/** Store for one draft: per-owner device key plus the owner-free account sync id. */
export function ownWordsStore(
  ownerId: string | undefined,
  kind: string,
  content: unknown,
  title: string,
) {
  if (!ownerId) return undefined;
  return {
    key: ownWordsStorageKey(ownerId, kind, content),
    syncId: ownWordsSyncId(kind, content),
    title,
  };
}

/** The labelled editor for `useOwnWords`. Every activation focuses it and scrolls it into view. */
export function OwnWordsField({
  value,
  onChange,
  activation,
  status,
  hint,
  rows = 12,
  className = "",
}: {
  value: string;
  onChange: (value: string) => void;
  activation: number;
  status: string;
  hint: string;
  rows?: number;
  className?: string;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => {
    if (!activation) return;
    ref.current?.focus({ preventScroll: true });
    ref.current?.scrollIntoView({ block: "center" });
  }, [activation]);
  return (
    <div className={className}>
      <label className="block">
        <span className="text-[13px] wght-620 text-[var(--color-apple-ink)]">
          내 표현으로 다시 쓰기
        </span>
        <span className="mt-1 block text-[12px] wght-450 text-[var(--color-apple-muted)]">
          {hint}
        </span>
        <textarea
          ref={ref}
          rows={rows}
          value={value}
          onChange={(event) => onChange(event.currentTarget.value)}
          className="mt-3 block w-full rounded-xl border border-[var(--color-apple-hairline)] bg-white px-3.5 py-3 text-[14.5px] leading-[1.7] wght-450 text-[var(--color-apple-ink)] transition-colors focus:border-[var(--color-apple-action)] focus:shadow-[0_0_0_3px_var(--color-accent-soft)]"
        />
      </label>
      <p role="status" className="mt-1.5 min-h-4 text-[12px] text-[var(--color-apple-muted)]">
        {status}
      </p>
    </div>
  );
}
