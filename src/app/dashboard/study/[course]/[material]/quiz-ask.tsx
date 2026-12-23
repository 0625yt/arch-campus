"use client";

import { useEffect, useState } from "react";
import { GenerateButton, type SiblingMaterialOption } from "./generate-button";

const dismissKey = (materialId: string) => `arch-quiz-ask:${materialId}`;

/**
 * Asked once the summary is ready and the material has no questions yet: questions are never
 * made on upload by themselves (they cost AI usage), so the student decides here. "나중에"
 * hides the ask for this material on this device; the full generator stays at the bottom.
 */
export function QuizAsk({
  courseSlug,
  courseId,
  materialId,
  materialTitle,
  materialType,
  siblingMaterials,
  className = "",
}: {
  courseSlug: string;
  courseId?: string | null;
  materialId: string;
  materialTitle: string;
  materialType?: string;
  siblingMaterials?: SiblingMaterialOption[];
  className?: string;
}) {
  // null until the stored choice is read, so a dismissed ask never flashes in.
  const [hidden, setHidden] = useState<boolean | null>(null);
  useEffect(() => {
    try {
      setHidden(window.localStorage.getItem(dismissKey(materialId)) === "1");
    } catch {
      setHidden(false);
    }
  }, [materialId]);

  if (hidden !== false) return null;

  function dismiss() {
    try {
      window.localStorage.setItem(dismissKey(materialId), "1");
    } catch {
      // Private mode: the ask just comes back next visit.
    }
    setHidden(true);
  }

  return (
    <section
      aria-labelledby="quiz-ask-title"
      className={`glass-card home-glass rounded-[24px] px-5 py-5 sm:px-7 sm:py-6 ${className}`}
    >
      <p className="text-[13px] wght-600 text-[var(--color-apple-success)]">요약이 준비됐어요</p>
      <h2
        id="quiz-ask-title"
        className="mt-1 text-[20px] leading-snug wght-620 text-fg sm:text-[22px]"
        style={{ letterSpacing: "-0.02em" }}
      >
        이 자료로 연습문제도 만들까요?
      </h2>
      <p className="mt-1.5 max-w-[560px] text-[14px] leading-[1.55] text-fg-muted">
        이 자료의 문장으로만 문제를 만들어요. 만들지 않아도 요약은 그대로 볼 수 있어요.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <GenerateButton
          variant="primary"
          courseSlug={courseSlug}
          courseId={courseId}
          materialId={materialId}
          materialTitle={materialTitle}
          materialType={materialType}
          siblingMaterials={siblingMaterials}
          autoOpen={false}
        />
        <button
          type="button"
          onClick={dismiss}
          className="inline-flex min-h-11 items-center rounded-full px-4 text-[14px] wght-560 text-fg-muted hover:bg-surface-strong hover:text-fg"
        >
          나중에
        </button>
      </div>
    </section>
  );
}
