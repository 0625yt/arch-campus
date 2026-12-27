"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import styles from "./admin.module.css";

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
    <div className={styles.chips}>
      {active && (
        <button
          type="button"
          aria-label="15초 자동 갱신"
          aria-pressed={!paused}
          onClick={() => setPaused(!paused)}
          className={styles.plain}
        >
          {paused ? "자동 갱신 꺼짐" : "15초 자동 갱신"}
        </button>
      )}
      <button
        type="button"
        disabled={pending}
        onClick={() => startTransition(() => router.refresh())}
        className={styles.plain}
      >
        {pending ? "갱신 중…" : "새로고침"}
      </button>
    </div>
  );
}
