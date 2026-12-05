"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

export function AdminAutoRefresh({ active = true }: { active?: boolean }) {
  const router = useRouter();
  const [paused, setPaused] = useState(false);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!active || paused || pending) return;
    function refreshIfVisible() {
      if (document.visibilityState === "visible") startTransition(() => router.refresh());
    }
    const timer = window.setInterval(refreshIfVisible, 15_000);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [active, paused, pending, router]);

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      {active && (
        <button
          type="button"
          aria-label="15초 자동 갱신"
          aria-pressed={!paused}
          onClick={() => setPaused(!paused)}
          className="min-h-11 rounded-full border border-line px-3 font-semibold text-fg"
        >
          {paused ? "자동 갱신 꺼짐" : "15초 자동 갱신"}
        </button>
      )}
      <button
        type="button"
        disabled={pending}
        onClick={() => startTransition(() => router.refresh())}
        className="min-h-11 rounded-full border border-line px-3 font-semibold text-fg disabled:opacity-60"
      >
        {pending ? "갱신 중…" : "새로고침"}
      </button>
    </div>
  );
}
