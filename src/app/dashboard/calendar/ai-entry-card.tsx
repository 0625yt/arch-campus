"use client";

import { ArrowRight, CalendarPlus } from "lucide-react";
import { TypeInText } from "@/components/type-in-text";

export function AiEntryCard({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex w-full items-center gap-3 rounded-[14px] border border-[var(--color-apple-action)]/30 bg-[var(--color-apple-action-soft)] px-3 py-2.5 text-left sm:py-3 transition-colors hover:border-[var(--color-apple-action)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-apple-action)] sm:gap-4 sm:px-4"
    >
      <span
        aria-hidden
        className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--color-apple-action)] text-white sm:size-10"
      >
        <CalendarPlus size={20} strokeWidth={1.8} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] wght-700 text-[var(--color-apple-ink)] sm:text-base">
          문장으로 일정 추가
        </span>
        <span className="mt-0.5 hidden text-[13px] wght-450 text-[var(--color-apple-muted)] sm:block">
          <TypeInText text="예시 · 다음 주 화요일 오후 3시 영어 과제" />
        </span>
      </span>
      <ArrowRight
        aria-hidden
        className="size-5 shrink-0 text-[var(--color-apple-action)] motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5"
        strokeWidth={1.8}
      />
    </button>
  );
}
