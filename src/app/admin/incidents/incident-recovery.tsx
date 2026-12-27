"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import styles from "../admin.module.css";

export function IncidentRecovery({ id }: { id: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function start() {
    setPending(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/incidents/${id}/recover`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || "복구를 시작하지 못했어요.");
      }
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "복구를 시작하지 못했어요.");
      setPending(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <button type="button" disabled={pending} onClick={start} className={styles.stone}>
        {pending ? "복구 요청 중…" : "해결하기"}
      </button>
      <p className={styles.sub}>기존 작업을 한 번 다시 실행해요.</p>
      {error && (
        <p role="alert" className="w-full text-[14px] text-[var(--color-urgent-strong)]">
          {error}
        </p>
      )}
    </div>
  );
}
