"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Modal } from "@/components/modal";
import plain from "@/components/plain.module.css";
import form from "@/components/tool-form.module.css";
import type { QuizSourceMaterial } from "@/lib/data/materials";
import { GenerateForm } from "../study/[course]/[material]/generate-form";

export function NewQuizLauncher({
  sources,
  initialMaterialId,
  examScopeRevision,
  examScopeLabel,
}: {
  sources: QuizSourceMaterial[];
  initialMaterialId?: string;
  examScopeRevision?: number;
  examScopeLabel?: string;
}) {
  const requestedSource = sources.find(
    (source) => source.id === initialMaterialId && source.canGenerate,
  );
  const firstAvailable =
    requestedSource ?? sources.find((source) => source.canGenerate) ?? sources[0];
  const [open, setOpen] = useState(Boolean(requestedSource));
  const [selectedId, setSelectedId] = useState(firstAvailable?.id ?? "");
  const selected = sources.find((source) => source.id === selectedId) ?? firstAvailable;
  const useExamScope = examScopeRevision !== undefined;
  const siblings = selected?.courseId
    ? sources
        .filter((source) => source.courseId === selected.courseId && source.id !== selected.id)
        .map((source) => ({ id: source.id, title: source.title, type: source.type }))
    : [];

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={sources.length === 0}
        className={`${plain.main} w-full sm:w-auto`}
      >
        <Plus aria-hidden size={15} strokeWidth={2} />새 문제
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="새 문제 만들기"
        description={selected?.title ?? "문제로 바꿀 자료를 선택하세요"}
        size="md"
      >
        {selected ? (
          <div>
            {useExamScope ? (
              <div className="rounded-[20px] bg-[var(--color-surface)] p-3 text-[15px]">
                <strong>시험 범위 자료 {sources.length}개</strong>
                {examScopeLabel && (
                  <p className="mt-1 break-words text-[var(--color-fg-muted)]">{examScopeLabel}</p>
                )}
                <ul
                  className="mt-1 space-y-1 text-[var(--color-fg-muted)]"
                  aria-label="문제 생성에 사용할 시험 자료"
                >
                  {sources.map((source) => (
                    <li key={source.id}>{source.title}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <>
                <label
                  htmlFor="quiz-source-material"
                  className="text-[14px] wght-620 text-[var(--color-apple-ink)]"
                >
                  자료
                </label>
                <select
                  id="quiz-source-material"
                  value={selected.id}
                  onChange={(event) => setSelectedId(event.target.value)}
                  className={`${form.field} mt-2 w-full`}
                >
                  {sources.map((source) => (
                    <option key={source.id} value={source.id} disabled={!source.canGenerate}>
                      {source.courseName ? `${source.courseName}, ` : ""}
                      {source.title}
                      {!source.canGenerate ? ", 다시 업로드 필요" : ""}
                    </option>
                  ))}
                </select>
              </>
            )}
            {!selected.canGenerate ? (
              <p className={`${plain.alert} mt-4`}>
                이 자료는 본문을 충분히 읽지 못했어요. 원본을 다시 올리면 근거가 확인된 문제만 만들
                수 있어요.
              </p>
            ) : (
              // The sheet is taller than a phone, so its button stays in reach.
              <div className="mt-7 border-t border-[var(--color-apple-hairline)] pt-6 [&_[data-go]]:sticky [&_[data-go]]:-bottom-5 [&_[data-go]]:z-10 sm:[&_[data-go]]:-bottom-6">
                <GenerateForm
                  key={selected.id}
                  courseSlug={selected.courseName ?? "개인 공부"}
                  courseId={selected.courseId}
                  materialId={selected.id}
                  materialType={selected.type}
                  siblingMaterials={siblings}
                  examScopeRevision={examScopeRevision}
                />
              </div>
            )}
          </div>
        ) : (
          <p className="text-[15px] text-[var(--color-apple-muted)]">
            먼저 공부 화면에서 자료를 하나 올려 주세요.
          </p>
        )}
      </Modal>
    </>
  );
}
