"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/components/modal";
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
                className="inline-flex min-h-11 items-center justify-center rounded-full border border-[var(--color-apple-hairline)] bg-white px-4 text-sm wght-560 text-[var(--color-apple-action)] hover:border-[var(--color-apple-action)]"
              >
                {count}문제
              </button>
            ))}
          <button
            type="button"
            onClick={() => setSkipped(!skipped)}
            className="inline-flex min-h-11 items-center rounded-full px-3 text-sm wght-560 text-[var(--color-apple-muted)] hover:bg-[var(--color-apple-pearl)] hover:text-[var(--color-apple-ink)]"
          >
            {skipped ? "문제 선택 다시 보기" : "지금은 만들지 않기"}
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={
            variant === "primary"
              ? "group inline-flex h-[48px] items-center justify-center rounded-full bg-[var(--color-apple-action)] px-7 text-[15px] wght-560 text-on-accent transition-all duration-150 hover:bg-[var(--color-apple-action-hover)] active:scale-[0.97]"
              : "group inline-flex h-[36px] items-center justify-center rounded-full bg-[var(--color-apple-action)] px-5 text-[14px] wght-450 text-on-accent transition-colors hover:bg-[var(--color-apple-action-hover)]"
          }
          style={{ letterSpacing: "-0.012em" }}
        >
          {isExamMaterial ? "기출문제 추출하기" : "문제 만들기"}
          <span className="ml-1.5 transition-transform group-hover:translate-x-0.5">›</span>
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
