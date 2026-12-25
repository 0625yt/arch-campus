"use client";

import { useState } from "react";
import { Modal } from "@/components/modal";
import plain from "@/components/plain.module.css";
import form from "@/components/tool-form.module.css";
import {
  type FeedbackTargetType,
  QUIZ_ITEM_CATEGORIES,
  SUMMARY_CATEGORIES,
} from "@/lib/schemas/feedback-categories";

interface Props {
  targetType: FeedbackTargetType;
  targetId: string;
  generationId?: string;
  quizQuestionIndex?: number;
  onClose: () => void;
}

export function FeedbackModal({
  targetType,
  targetId,
  generationId,
  quizQuestionIndex,
  onClose,
}: Props) {
  const categories = targetType === "summary" ? SUMMARY_CATEGORIES : QUIZ_ITEM_CATEGORIES;
  const [rating, setRating] = useState<number>(0);
  const [category, setCategory] = useState<string>(categories[0].value);
  const [body, setBody] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit() {
    if (rating < 1) {
      setErr("별점을 선택해주세요");
      return;
    }
    setSubmitting(true);
    setErr(null);
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType,
          targetId,
          generationId,
          rating,
          category,
          body: body.trim() || undefined,
          quizQuestionIndex,
        }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setErr(j.error ?? "저장에 실패했어요");
        setSubmitting(false);
        return;
      }
      onClose();
    } catch {
      setErr("네트워크 오류");
      setSubmitting(false);
    }
  }

  return (
    <Modal open onClose={onClose} title="결과 피드백" size="sm" chromeless>
      <div className="w-full max-w-md bg-[var(--color-tile)] p-6 pb-7">
        <h2 className={plain.title}>이 결과 어땠어요?</h2>
        <p className={plain.lead}>남겨 준 의견은 관리자만 봐요.</p>

        <div className="mt-4">
          <div className="text-[15px] wght-560 text-fg">별점</div>
          <div className="mt-1 -ml-1.5 flex">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                aria-label={`${n}점`}
                onClick={() => setRating(n)}
                className={`grid h-12 w-12 place-items-center text-[34px] leading-none ${
                  n <= rating ? "text-[#ffb224]" : "text-fg/15"
                }`}
              >
                ★
              </button>
            ))}
            <span className="ml-2 self-center text-[15px] text-sub">
              {rating > 0 ? `${rating}점` : "선택"}
            </span>
          </div>
        </div>

        <div className="mt-4">
          <label className="text-[15px] wght-560 text-fg" htmlFor="fb-cat">
            분류
          </label>
          <select
            id="fb-cat"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className={`${form.field} mt-1 w-full`}
          >
            {categories.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-4">
          <label className="text-[15px] wght-560 text-fg" htmlFor="fb-body">
            한 줄 의견 (선택, 500자)
          </label>
          <textarea
            id="fb-body"
            value={body}
            onChange={(e) => setBody(e.target.value.slice(0, 500))}
            rows={3}
            placeholder="구체적일수록 빠르게 고칠 수 있어요"
            className={`${form.field} mt-1 w-full`}
          />
          <div className="mt-1 text-right text-[13px] text-sub">{body.length}/500</div>
        </div>

        {err && <div className="mt-2 text-[15px] text-urgent">{err}</div>}

        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={plain.plainButton}>
            취소
          </button>
          <button type="button" disabled={submitting} onClick={submit} className={plain.main}>
            {submitting ? "보내는 중…" : "보내기"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
