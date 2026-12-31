"use client";

import { Ellipsis } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { tell } from "@/components/ask";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Modal } from "@/components/modal";
import plain from "@/components/plain.module.css";
import { pingSidebarCourses } from "@/components/sidebar";
import form from "@/components/tool-form.module.css";
import { clientErrorMessage } from "@/lib/client-error";
import { LECTURE_TITLE_MAX } from "@/lib/lecture-recording";

interface CoursePick {
  id: string;
  name: string;
}

/**
 * 자료 카드 우측 ⋯ 버튼 — 이름 변경·강의 이동·삭제. 클릭 시 카드 Link 네비 막아야 함.
 *
 * 부모 카드가 <Link>로 감싸져 있어 모든 click이 라우팅으로 가버린다.
 * 메뉴/모달 열기 click은 stopPropagation + preventDefault.
 */
export function MaterialActionsMenu({
  materialId,
  initialTitle,
  currentCourseId,
  courses,
  isLecture = false,
  onDeleteOptimistic,
  onDeleteFailed,
}: {
  materialId: string;
  initialTitle: string;
  currentCourseId?: string | null;
  courses?: CoursePick[];
  /** The transcript of a recording, which stays when this copy is deleted. */
  isLecture?: boolean;
  /** 호출하면 grid에서 즉시 숨김 — 서버 응답 기다리지 않음 */
  onDeleteOptimistic?: (id: string) => void;
  /** 서버 삭제 실패 시 다시 보이게 복구 */
  onDeleteFailed?: (id: string) => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [moving, setMoving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [title, setTitle] = useState(initialTitle);
  const [targetCourse, setTargetCourse] = useState<string>(currentCourseId ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  // 외부 클릭 시 메뉴 닫기 (모달은 자체 ESC/backdrop)
  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  function stop(e: React.MouseEvent | React.PointerEvent) {
    e.preventDefault();
    e.stopPropagation();
  }

  async function handleRename(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    const trimmed = title.trim();
    if (!trimmed) {
      setError("제목을 비울 수 없어요");
      return;
    }
    if (trimmed === initialTitle) {
      setRenaming(false);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/materials/${materialId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: trimmed }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.error ?? "고치지 못했어요. 다시 시도해 주세요.");
        return;
      }
      setRenaming(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    // 모달 즉시 닫고 grid에서 숨김 — 서버 응답은 백그라운드
    setConfirmDelete(false);
    onDeleteOptimistic?.(materialId);
    try {
      const res = await fetch(`/api/materials/${materialId}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        onDeleteFailed?.(materialId);
        void tell("자료를 삭제하지 못했어요", json.error);
        return;
      }
      pingSidebarCourses();
      router.refresh();
    } catch (e) {
      onDeleteFailed?.(materialId);
      void tell(
        "자료를 삭제하지 못했어요",
        clientErrorMessage(e, "연결이 잠깐 끊겼어요. 다시 시도해 주세요."),
      );
    }
  }

  async function handleMove(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const newCourseId = targetCourse || null;
    if (newCourseId === (currentCourseId ?? null)) {
      setMoving(false);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/materials/${materialId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ course_id: newCourseId }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.error ?? "옮기지 못했어요. 다시 시도해 주세요.");
        return;
      }
      setMoving(false);
      pingSidebarCourses();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const canMove = (courses?.length ?? 0) > 0;

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        aria-label="자료 메뉴"
        onClick={(e) => {
          stop(e);
          setOpen((v) => !v);
        }}
        className="inline-flex h-11 w-11 items-center justify-center rounded-full text-[16px] text-[var(--color-apple-muted)] transition-colors"
      >
        <span className="inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-[var(--color-apple-pearl)] hover:text-[var(--color-apple-ink)]">
          <Ellipsis size={18} aria-hidden />
        </span>
      </button>

      {open && (
        <div className="absolute right-0 top-11 z-30 min-w-[140px] rounded-[20px] bg-group py-1">
          <MenuItem
            label="이름 변경"
            onClick={() => {
              setOpen(false);
              setTitle(initialTitle);
              setRenaming(true);
            }}
          />
          {canMove && (
            <MenuItem
              label={currentCourseId ? "강의 변경" : "과목으로 옮기기"}
              onClick={() => {
                setOpen(false);
                setTargetCourse(currentCourseId ?? "");
                setMoving(true);
              }}
            />
          )}
          {/* Outside a course this copy is the only way back to the recording. */}
          {isLecture && !currentCourseId ? null : (
            <MenuItem
              label="삭제"
              destructive
              onClick={() => {
                setOpen(false);
                setConfirmDelete(true);
              }}
            />
          )}
        </div>
      )}

      <Modal open={renaming} onClose={() => setRenaming(false)} title="자료 이름 변경">
        <form onSubmit={handleRename} className="flex flex-col gap-4">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={isLecture ? LECTURE_TITLE_MAX : 160}
            className={`${form.field} w-full`}
          />
          {error && (
            <p className="rounded-[16px] bg-[var(--color-urgent)]/10 px-3 py-2 text-[16px] wght-560 text-[var(--color-urgent-strong)]">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRenaming(false)}
              disabled={busy}
              className="min-h-11 rounded-[16px] px-3.5 text-[16px] wght-560 text-[var(--color-apple-muted)] hover:bg-[var(--color-apple-pearl)] hover:text-[var(--color-apple-ink)] disabled:opacity-50"
            >
              취소
            </button>
            <button type="submit" disabled={busy} className={plain.main}>
              {busy ? "저장 중…" : "저장"}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={moving}
        onClose={() => setMoving(false)}
        title="강의 변경"
        description={
          isLecture
            ? "이 수업의 녹음과 정리도 함께 옮겨요."
            : "이 자료를 다른 강의로 옮겨요. '미분류'로도 옮길 수 있어요."
        }
      >
        <form onSubmit={handleMove} className="flex flex-col gap-4">
          <select
            value={targetCourse}
            onChange={(e) => setTargetCourse(e.target.value)}
            className={`${form.field} w-full`}
          >
            {isLecture ? (
              targetCourse ? null : (
                <option value="">과목 고르기</option>
              )
            ) : (
              <option value="">미분류 (강의 없음)</option>
            )}
            {(courses ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {error && (
            <p className="rounded-[16px] bg-[var(--color-urgent)]/10 px-3 py-2 text-[16px] wght-560 text-[var(--color-urgent-strong)]">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setMoving(false)}
              disabled={busy}
              className="min-h-11 rounded-[16px] px-3.5 text-[16px] wght-560 text-[var(--color-apple-muted)] hover:bg-[var(--color-apple-pearl)] hover:text-[var(--color-apple-ink)] disabled:opacity-50"
            >
              취소
            </button>
            <button type="submit" disabled={busy} className={plain.main}>
              {busy ? "이동 중…" : "이동"}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={confirmDelete}
        title="자료 삭제"
        description={
          isLecture
            ? `"${initialTitle}"\n\n이 수업에 질문한 대화가 함께 사라져요. 녹음과 정리는 강의 녹음에 남아 있어요.`
            : `"${initialTitle}"\n\n자료와 원본 파일이 같이 사라져요. 되돌릴 수 없어요.`
        }
        confirmLabel="삭제"
        destructive
        onConfirm={handleDelete}
        onClose={() => setConfirmDelete(false)}
      />
    </div>
  );
}

function MenuItem({
  label,
  destructive,
  onClick,
}: {
  label: string;
  destructive?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        destructive
          ? "block min-h-11 w-full px-3.5 py-1.5 text-left text-[14px] wght-560 text-[var(--color-urgent-strong)] hover:bg-[var(--color-urgent)]/10"
          : "block min-h-11 w-full px-3.5 py-1.5 text-left text-[14px] wght-560 text-[var(--color-apple-ink)] hover:bg-[var(--color-apple-pearl)]"
      }
    >
      {label}
    </button>
  );
}
