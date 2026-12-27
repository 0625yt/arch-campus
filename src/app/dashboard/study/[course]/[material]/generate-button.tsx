"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/components/modal";
import plain from "@/components/plain.module.css";
import form from "@/components/tool-form.module.css";
import { GenerateForm } from "./generate-form";

const SUMMARY_QUIZ_COUNTS = [10, 20, 30];

export interface SiblingMaterialOption {
  id: string;
  title: string;
  type: string;
}

interface Props {
  courseSlug: string;
  courseId?: string | null;
  materialId: string;
  materialTitle: string;
  materialType?: string;
  /** "primary" — 다크 푸터 위 흰 pill. "compact" — 호환용 (사용 X) */
  variant?: "primary" | "compact";
  /** 같은 강의의 다른 자료들 — 묶음 출제 옵션 (현재 자료 제외하고 넘긴다). */
  siblingMaterials?: SiblingMaterialOption[];
  showCountChoices?: boolean;
  /** Open on `?studyPractice=1`. Only one generator on a page should, or two modals stack. */
  autoOpen?: boolean;
}

export function GenerateButton({
  courseSlug,
  courseId,
  materialId,
  materialTitle,
  materialType,
  variant = "primary",
  siblingMaterials,
  showCountChoices = false,
  autoOpen = true,
}: Props) {
  const [open, setOpen] = useState(false);
  const [initialCount, setInitialCount] = useState<number>();
  const [skipped, setSkipped] = useState(false);
  const isExamMaterial = materialType === "exam";
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    if (autoOpen && !isExamMaterial && query.get("studyPractice") === "1") setOpen(true);
  }, [autoOpen, isExamMaterial]);

  return (
    <>
      {showCountChoices && !isExamMaterial ? (
        <div className="flex flex-wrap items-center gap-2">
          {!skipped &&
            SUMMARY_QUIZ_COUNTS.map((count) => (
              <button
                key={count}
                type="button"
                onClick={() => {
                  setInitialCount(count);
                  setOpen(true);
                }}
                className={plain.button}
              >
                {count}문제
              </button>
            ))}
          <button type="button" onClick={() => setSkipped(!skipped)} className={plain.plainButton}>
            {skipped ? "문제 선택 다시 보기" : "지금은 만들지 않기"}
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={variant === "primary" ? form.go : plain.main}
        >
          {isExamMaterial ? "기출문제 추출하기" : "문제 만들기"}
        </button>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={isExamMaterial ? "기출문제 추출하기" : "문제 만들기"}
        description={materialTitle}
        size="md"
        initialFocus={initialCount === undefined ? "input" : "dialog"}
      >
        <GenerateForm
          courseSlug={courseSlug}
          courseId={courseId}
          materialId={materialId}
          materialType={materialType}
          siblingMaterials={siblingMaterials}
          initialCount={initialCount}
        />
      </Modal>
    </>
  );
}
