"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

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
    <div className="mt-3 space-y-1">
      <button
        type="button"
        disabled={pending}
        onClick={start}
        className="min-h-11 rounded-lg bg-blue-700 px-3 text-xs font-semibold text-white disabled:opacity-60"
      >
        {pending ? "복구 요청 중…" : "해결하기"}
      </button>
      <p className="text-xs text-neutral-600">기존 작업을 한 번 다시 실행합니다.</p>
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
