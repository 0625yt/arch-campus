"use client";

import { useEffect, useRef, useState } from "react";
import {
  loadAssignmentState,
  syncAssignmentState,
} from "@/app/dashboard/tools/assignment/assignment-storage";
import { ownWordsStorageKey, ownWordsSyncId } from "@/lib/own-words";

type OwnWordsSnapshot = { text: string; version: number };

/** Where a rewrite is kept: this device (`key`) and the owner's account (`syncId`). */
export type OwnWordsStore = { key: string; syncId: string; owner: string; title: string };

type PendingSave = { syncId: string; owner: string; title: string; snapshot: OwnWordsSnapshot };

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

const saveLabel = (result: string) =>
  result === "saved"
    ? "계정에 저장했어요."
    : result === "account"
      ? "다른 계정으로 바뀌어 저장을 멈췄어요. 이 기기에는 남아 있어요."
      : "이 기기에 저장했어요. 계정 연결을 확인해 주세요.";

/**
 * The student's own rewrite of an AI draft (CLAUDE.md §4 guard 3). `text` is null until the
 * student starts rewriting. With a store the rewrite is kept on this device and in the
 * owner's account, so it survives a reload, another device, and reopening the same result
 * from the wizard, a saved conversation job or the history page.
 *
 * The device copy loads at once; the account copy only when the student opens the editor,
 * so a long conversation does not fetch one copy per answer. Every save carries the draft
 * id and owner it was made for, and a save after a sign-in change is refused by the server.
 */
export function useOwnWords(store?: OwnWordsStore) {
  const [text, setText] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [activation, setActivation] = useState(0);
  const pending = useRef<PendingSave | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const edited = useRef(false);
  const remoteChecked = useRef(false);
  const current = useRef(store);
  current.current = store;
  const key = store?.key;
  const syncId = store?.syncId;

  function send(item: PendingSave) {
    void syncAssignmentState(
      "drafts",
      {
        id: item.syncId,
        title: item.title.slice(0, 180),
        version: item.snapshot.version,
        snapshot: item.snapshot,
      },
      item.owner,
    ).then((result) => {
      if (pending.current === item && result !== "offline") pending.current = null;
      if (current.current?.syncId === item.syncId) setStatus(saveLabel(result));
    });
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: send only reads refs; the effect follows the draft.
  useEffect(() => {
    setText(null);
    setStatus("");
    edited.current = false;
    remoteChecked.current = false;
    if (!key) return;
    try {
      const local = readLocal(key);
      if (local) {
        setText(local.text);
        setStatus("이 기기에 저장해 둔 고친 글을 불러왔어요.");
      }
    } catch {
      // Storage can be blocked (private mode); the editor still works for this visit.
    }
    const flush = () => {
      if (pending.current) send(pending.current);
    };
    window.addEventListener("online", flush);
    window.addEventListener("pagehide", flush);
    return () => {
      clearTimeout(timer.current);
      // The save in flight still goes to the draft it was made for, never the next one.
      flush();
      pending.current = null;
      window.removeEventListener("online", flush);
      window.removeEventListener("pagehide", flush);
    };
  }, [key, syncId]);

  /** Loads the account copy once, unless the student has already typed here. */
  async function loadRemote() {
    const target = current.current;
    if (!target || remoteChecked.current) return;
    remoteChecked.current = true;
    const remote = await loadAssignmentState<{ snapshot: OwnWordsSnapshot } | null>(
      "drafts",
      target.syncId,
      target.owner,
    ).catch(() => undefined);
    if (edited.current || current.current?.syncId !== target.syncId) return;
    const remoteCopy = remote && typeof remote.snapshot?.text === "string" ? remote.snapshot : null;
    let local: OwnWordsSnapshot | null = null;
    try {
      local = readLocal(target.key);
    } catch {
      // Account copy below still applies.
    }
    if (remoteCopy && (!local || remoteCopy.version > local.version)) {
      setText(remoteCopy.text);
      setStatus("계정에 저장해 둔 고친 글을 불러왔어요.");
      try {
        localStorage.setItem(target.key, JSON.stringify(remoteCopy));
      } catch {
        // The account copy is the saved one.
      }
    } else if (
      local &&
      remote !== undefined &&
      (!remoteCopy || local.version > remoteCopy.version)
    ) {
      // This device has a copy the account lacks (e.g. written before account sync).
      const item = {
        syncId: target.syncId,
        owner: target.owner,
        title: target.title,
        snapshot: { text: local.text, version: local.version || 1 },
      };
      pending.current = item;
      send(item);
    }
  }

  function update(value: string) {
    setText(value);
    edited.current = true;
    const target = current.current;
    if (!target) return;
    const snapshot = { text: value, version: Date.now() };
    try {
      localStorage.setItem(target.key, JSON.stringify(snapshot));
      setStatus("이 기기에 저장했어요.");
    } catch {
      setStatus("이 기기에 저장하지 못했어요. 고친 글을 복사해 두세요.");
    }
    const item = { syncId: target.syncId, owner: target.owner, title: target.title, snapshot };
    pending.current = item;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (pending.current === item) send(item);
    }, 1200);
  }

  /** Opens the editor (seeded with the draft the first time) and moves the cursor into it. */
  function start(seed: string) {
    setText((value) => value ?? seed);
    setActivation((count) => count + 1);
    void loadRemote();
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
    owner: ownerId,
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
