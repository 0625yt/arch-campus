"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import styles from "../admin.module.css";

export function ReviewButtons({ id, disabled }: { id: string; disabled: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function review(action: "approve" | "reject") {
    setPending(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/academic-calendars/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        setError(body.error ?? "처리하지 못했어요. 다시 눌러 주세요.");
        return;
      }
      router.refresh();
    } catch {
      setError("처리하지 못했어요. 다시 눌러 주세요.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        className={styles.stone}
        disabled={disabled || pending}
        onClick={() => void review("approve")}
      >
        승인
      </button>
      <button
        type="button"
        className={styles.plain}
        disabled={disabled || pending}
        onClick={() => void review("reject")}
      >
        반려
      </button>
      {error && (
        <p role="alert" className="text-[14px] text-[var(--color-urgent-strong)]">
          {error}
        </p>
      )}
    </div>
  );
}
