"use client";

import { Plus } from "lucide-react";

/** Sentence entry looks like a quiet input line; pressing it opens the full entry panel. */
export function AiEntryCard({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex min-h-12 w-full items-center gap-3 rounded-[14px] border border-[var(--color-line-strong)] bg-[var(--color-bg)] px-4 text-left transition-colors hover:border-[var(--color-apple-action)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-apple-action)]"
    >
      <Plus
        aria-hidden
        size={18}
        strokeWidth={1.8}
        className="shrink-0 text-[var(--color-apple-muted)] transition-colors group-hover:text-[var(--color-apple-action)]"
      />
      <span className="min-w-0 flex-1 truncate">
        <span className="text-[15px] wght-500 text-[var(--color-apple-ink)]">
          문장으로 일정 추가
        </span>
        <span className="ml-3 hidden text-[15px] text-[var(--color-apple-muted)] sm:inline">
          예) 다음 주 화요일 오후 3시 영어 과제
        </span>
      </span>
    </button>
  );
}
