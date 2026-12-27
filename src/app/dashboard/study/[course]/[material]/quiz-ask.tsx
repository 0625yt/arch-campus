"use client";

import { useEffect, useState } from "react";
import plain from "@/components/plain.module.css";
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
    <section aria-labelledby="quiz-ask-title" className={`${plain.box} ${className}`}>
      <h2 id="quiz-ask-title" className={plain.title}>
        이 자료로 연습문제도 만들까요?
      </h2>
      <p className={plain.lead}>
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
        <button type="button" onClick={dismiss} className={plain.plainButton}>
          나중에
        </button>
      </div>
    </section>
  );
}
