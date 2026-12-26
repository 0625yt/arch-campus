"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import plain from "@/components/plain.module.css";
import form from "@/components/tool-form.module.css";
import { isImeComposing } from "@/lib/ime";

export interface ChatThreadSummary {
  id: string;
  title: string;
  last_message_at: string | null;
  created_at: string;
}

/**
 * ChatPanel 헤더의 thread selector — 드롭다운 안에 목록 + 새 스레드 + 각 스레드 rename·삭제.
 */
export function ChatThreadMenu({
  threads,
  currentId,
  onSelect,
  onCreateNew,
  onRename,
  onDelete,
}: {
  threads: ChatThreadSummary[];
  currentId: string | null;
  onSelect: (id: string) => void;
  onCreateNew: () => void;
  onRename: (id: string, nextTitle: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  // outside click → 닫기
  useEffect(() => {
    if (!open) return;
    function onClick(e: MouseEvent) {
      if (!rootRef.current) return;
      if (!rootRef.current.contains(e.target as Node)) {
        setOpen(false);
        setRenamingId(null);
        setConfirmDeleteId(null);
      }
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((p) => !p)}
        className={plain.button}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        {threads.length === 0 ? "새 대화" : `대화 ${threads.length}개`}
        <ChevronDown size={15} aria-hidden />
      </button>

      {open && (
        <div
          role="menu"
          className="elev-2 absolute top-full right-0 mt-1.5 w-[280px] overflow-hidden rounded-[20px] bg-tile"
        >
          <button
            type="button"
            onClick={() => {
              onCreateNew();
              setOpen(false);
            }}
            className="block w-full border-b border-[var(--color-apple-hairline)] min-h-11 px-4 text-left text-[15px] wght-560 text-[var(--color-apple-action)] hover:bg-[var(--color-apple-pearl)]"
          >
            새 대화 시작
          </button>

          <div className="max-h-[280px] overflow-y-auto">
            {threads.length === 0 ? (
              <p className="px-3 py-4 text-center text-[16px] wght-450 text-[var(--color-apple-muted)]">
                아직 대화가 없어요
              </p>
            ) : (
              threads.map((t) => (
                <ThreadRow
                  key={t.id}
                  thread={t}
                  active={t.id === currentId}
                  renaming={renamingId === t.id}
                  renameText={renamingId === t.id ? renameText : ""}
                  confirmingDelete={confirmDeleteId === t.id}
                  onSelect={() => {
                    onSelect(t.id);
                    setOpen(false);
                  }}
                  onStartRename={() => {
                    setRenamingId(t.id);
                    setRenameText(t.title);
                    setConfirmDeleteId(null);
                  }}
                  onChangeRename={setRenameText}
                  onSubmitRename={async () => {
                    const next = renameText.trim();
                    if (next && next !== t.title) {
                      await onRename(t.id, next);
                    }
                    setRenamingId(null);
                  }}
                  onCancelRename={() => setRenamingId(null)}
                  onStartDelete={() => {
                    setConfirmDeleteId(t.id);
                    setRenamingId(null);
                  }}
                  onConfirmDelete={async () => {
                    await onDelete(t.id);
                    setConfirmDeleteId(null);
                  }}
                  onCancelDelete={() => setConfirmDeleteId(null)}
                />
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ThreadRow({
  thread,
  active,
  renaming,
  renameText,
  confirmingDelete,
  onSelect,
  onStartRename,
  onChangeRename,
  onSubmitRename,
  onCancelRename,
  onStartDelete,
  onConfirmDelete,
  onCancelDelete,
}: {
  thread: ChatThreadSummary;
  active: boolean;
  renaming: boolean;
  renameText: string;
  confirmingDelete: boolean;
  onSelect: () => void;
  onStartRename: () => void;
  onChangeRename: (v: string) => void;
  onSubmitRename: () => Promise<void>;
  onCancelRename: () => void;
  onStartDelete: () => void;
  onConfirmDelete: () => Promise<void>;
  onCancelDelete: () => void;
}) {
  if (renaming) {
    return (
      <div className="border-b border-[var(--color-apple-hairline)] px-3 py-2">
        <input
          type="text"
          value={renameText}
          maxLength={100}
          onChange={(e) => onChangeRename(e.target.value)}
          onKeyDown={(e) => {
            if (isImeComposing(e.nativeEvent)) return;
            if (e.key === "Enter") {
              e.preventDefault();
              void onSubmitRename();
            } else if (e.key === "Escape") {
              e.preventDefault();
              onCancelRename();
            }
          }}
          className={`${form.field} w-full`}
        />
        <div className="mt-1.5 flex justify-end gap-1">
          <button
            type="button"
            onClick={onCancelRename}
            className="min-h-11 rounded-[16px] px-2 text-[15px] wght-450 text-[var(--color-apple-muted)] hover:text-[var(--color-apple-ink)]"
          >
            취소
          </button>
          <button
            type="button"
            onClick={() => void onSubmitRename()}
            className="rounded-[16px] bg-action px-1.5 py-0.5 text-[16px] wght-560 text-on-action"
          >
            저장
          </button>
        </div>
      </div>
    );
  }

  if (confirmingDelete) {
    return (
      <div className="border-b border-[var(--color-apple-hairline)] bg-[var(--color-urgent)]/5 px-3 py-2">
        <p className="text-[16px] leading-[1.45] wght-450 text-[var(--color-apple-ink)]">
          이 대화 삭제할까요? 메시지도 모두 사라져요.
        </p>
        <div className="mt-1.5 flex justify-end gap-1">
          <button
            type="button"
            onClick={onCancelDelete}
            className="min-h-11 rounded-[16px] px-2 text-[15px] wght-450 text-[var(--color-apple-muted)] hover:text-[var(--color-apple-ink)]"
          >
            취소
          </button>
          <button type="button" onClick={() => void onConfirmDelete()} className={plain.confirm}>
            삭제
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`group flex items-center gap-1.5 border-b border-line px-3 last:border-b-0 ${active ? "bg-[var(--color-apple-pearl)]" : "hover:bg-[var(--color-apple-pearl)]"}`}
    >
      <button
        type="button"
        onClick={onSelect}
        className="min-h-11 min-w-0 flex-1 break-keep py-2 text-left text-[15px] [overflow-wrap:anywhere] wght-450 text-[var(--color-apple-ink)]"
        title={thread.title}
      >
        {thread.title}
      </button>
      {/* Revealed on hover with a mouse; always shown on touch screens and to keyboard focus. */}
      <button
        type="button"
        onClick={onStartRename}
        className="min-h-11 px-1.5 text-[14px] wght-450 text-[var(--color-apple-muted)] opacity-0 transition-opacity hover:text-[var(--color-apple-action)] group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
        title="이름 바꾸기"
      >
        편집
      </button>
      <button
        type="button"
        onClick={onStartDelete}
        className="min-h-11 px-1.5 text-[14px] wght-450 text-[var(--color-apple-muted)] opacity-0 transition-opacity hover:text-[var(--color-urgent-strong)] group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
        title="삭제"
      >
        삭제
      </button>
    </div>
  );
}
