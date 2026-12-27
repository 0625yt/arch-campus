"use client";

import { useState } from "react";
import styles from "../admin.module.css";
import { AnalyzeResultSheet, type Cluster } from "./analyze-result-sheet";

export function AnalyzeButton({ selectedIds }: { selectedIds: string[] }) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<Cluster[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function analyze() {
    if (selectedIds.length === 0) {
      setErr("먼저 피드백을 골라 주세요");
      return;
    }
    setLoading(true);
    setErr(null);
    const res = await fetch("/api/admin/feedback/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: selectedIds }),
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setErr(j.error ?? "묶지 못했어요. 다시 눌러 주세요.");
      setLoading(false);
      return;
    }
    const j = await res.json();
    setResult(j.clusters ?? []);
    setLoading(false);
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          disabled={loading || selectedIds.length === 0}
          onClick={analyze}
          className={styles.stone}
        >
          {loading
            ? "묶는 중…"
            : selectedIds.length > 0
              ? `고른 ${selectedIds.length}개 AI로 묶기`
              : "AI로 묶기"}
        </button>
        {err ? (
          <p role="alert" className="text-[14px] text-[var(--color-urgent-strong)]">
            {err}
          </p>
        ) : (
          selectedIds.length === 0 && (
            <p className={styles.sub}>묶을 피드백을 아래에서 골라 주세요.</p>
          )
        )}
      </div>
      {result !== null && <AnalyzeResultSheet clusters={result} onClose={() => setResult(null)} />}
    </>
  );
}
