"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The student's own rewrite of an AI draft (CLAUDE.md §4 guard 3). `text` is null until the
 * student starts rewriting. With a storage key the rewrite is kept on this device, so it
 * survives a reload and reopening the same result elsewhere.
 */
export function useOwnWords(storageKey?: string) {
  const [text, setText] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [activation, setActivation] = useState(0);

  useEffect(() => {
    setText(null);
    setStatus("");
    if (!storageKey) return;
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved !== null) {
        setText(saved);
        setStatus("이 기기에 저장해 둔 고친 글을 불러왔어요.");
      }
    } catch {
      // Storage can be blocked (private mode); the editor still works for this visit.
    }
  }, [storageKey]);

  function update(value: string) {
    setText(value);
    if (!storageKey) return;
    try {
      localStorage.setItem(storageKey, value);
      setStatus("이 기기에 저장했어요.");
    } catch {
      setStatus("이 기기에 저장하지 못했어요. 고친 글을 복사해 두세요.");
    }
  }

  /** Opens the editor (seeded with the draft the first time) and moves the cursor into it. */
  function start(seed: string) {
    setText((current) => current ?? seed);
    setActivation((count) => count + 1);
  }

  return { text, update, start, activation, status };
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
