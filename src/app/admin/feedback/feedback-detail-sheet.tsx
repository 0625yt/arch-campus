"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Modal } from "@/components/modal";
import { FEEDBACK_STATUSES, type FeedbackStatus } from "@/lib/schemas/feedback";
import styles from "../admin.module.css";
import type { FeedbackItem } from "./feedback-list-client";
import { categoryLabel, STATUS_LABELS, targetLabel } from "./labels";

export function FeedbackDetailSheet({
  item,
  onClose,
}: {
  item: FeedbackItem;
  onClose: () => void;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<FeedbackStatus>(item.status as FeedbackStatus);
  const [adminNote, setAdminNote] = useState(item.admin_note ?? "");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setErr(null);
    const res = await fetch(`/api/admin/feedback/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status,
        adminNote: adminNote.trim() || undefined,
      }),
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setErr(j.error ?? "저장하지 못했어요. 다시 눌러 주세요.");
      setSaving(false);
      return;
    }
    onClose();
    router.refresh();
  }

  return (
    <Modal open onClose={onClose} title="피드백 자세히" size="md">
      <div className="grid gap-4">
        <p className={styles.facts}>
          <span>5점 중 {item.rating}점</span>
          <span>
            {targetLabel(item.target_type)}, {categoryLabel(item.target_type, item.category)}
          </span>
          <span>
            {new Date(item.created_at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}
          </span>
        </p>
        <p className={styles.quote}>{item.body ?? "내용 없이 평가만 남겼어요."}</p>
        <dl className={styles.ids}>
          <dt>작성자</dt>
          <dd>{item.owner_id}</dd>
          <dt>대상</dt>
          <dd>{item.target_id}</dd>
          <dt>생성 기록</dt>
          <dd>{item.generation_id ?? "없음"}</dd>
        </dl>
        <fieldset className={styles.chips}>
          <legend className={`${styles.sub} mb-1.5`}>상태</legend>
          {FEEDBACK_STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={status === s}
              onClick={() => setStatus(s)}
              className={`${styles.chip} ${styles.onPaper}`}
            >
              {STATUS_LABELS[s]}
            </button>
          ))}
        </fieldset>
        <label className={`${styles.field} ${styles.fieldOnPaper}`}>
          관리자 메모
          <textarea
            value={adminNote}
            onChange={(e) => setAdminNote(e.target.value.slice(0, 500))}
            rows={3}
          />
        </label>
        {err && (
          <p role="alert" className="text-[14px] text-[var(--color-urgent-strong)]">
            {err}
          </p>
        )}
        <button type="button" disabled={saving} onClick={save} className={styles.stone}>
          {saving ? "저장 중…" : "저장"}
        </button>
      </div>
    </Modal>
  );
}
