"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { FEEDBACK_STATUSES, type FeedbackStatus } from "@/lib/schemas/feedback";
import styles from "../admin.module.css";
import { AnalyzeButton } from "./analyze-button";
import { FeedbackDetailSheet } from "./feedback-detail-sheet";
import { categoryLabel, STATUS_LABELS, targetLabel } from "./labels";

export interface FeedbackItem {
  id: string;
  owner_id: string;
  target_type: string;
  target_id: string;
  generation_id: string | null;
  rating: number;
  category: string;
  body: string | null;
  status: string;
  admin_note: string | null;
  created_at: string;
  updated_at: string;
}

export function FeedbackListClient({
  items,
  currentStatus,
}: {
  items: FeedbackItem[];
  currentStatus: FeedbackStatus;
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [detail, setDetail] = useState<FeedbackItem | null>(null);

  function setStatus(s: FeedbackStatus) {
    const params = new URLSearchParams(sp.toString());
    params.set("status", s);
    router.push(`/admin/feedback?${params.toString()}`);
  }

  function toggle(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  }

  return (
    <div className={styles.stack}>
      <section aria-label="피드백 필터" className={`${styles.card} grid gap-3`}>
        <fieldset className={styles.chips}>
          <legend className="sr-only">상태</legend>
          {FEEDBACK_STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={currentStatus === s}
              onClick={() => setStatus(s)}
              className={styles.chip}
            >
              {STATUS_LABELS[s]}
            </button>
          ))}
        </fieldset>
        <AnalyzeButton selectedIds={Array.from(selected)} />
      </section>

      {items.length === 0 ? (
        <p className={styles.empty}>이 상태의 피드백이 없어요.</p>
      ) : (
        <ul className={styles.list}>
          {items.map((it) => (
            <li key={it.id} className="flex items-start">
              <label className={styles.pick}>
                <input
                  type="checkbox"
                  aria-label={`${targetLabel(it.target_type)} ${categoryLabel(it.target_type, it.category)} 피드백 고르기`}
                  checked={selected.has(it.id)}
                  onChange={() => toggle(it.id)}
                />
              </label>
              <button
                type="button"
                onClick={() => setDetail(it)}
                className="min-w-0 flex-1 py-3.5 text-left"
              >
                <span className={`${styles.title} block`}>
                  {it.body ?? "내용 없이 평가만 남김"}
                </span>
                <span className={`${styles.facts} mt-1`}>
                  <span>5점 중 {it.rating}점</span>
                  <span>
                    {targetLabel(it.target_type)}, {categoryLabel(it.target_type, it.category)}
                  </span>
                  <span>
                    {new Date(it.created_at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {detail && <FeedbackDetailSheet item={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}
