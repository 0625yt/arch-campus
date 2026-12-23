"use client";

import { ConfirmDialog } from "@/components/confirm-dialog";

/**
 * Asked before a timetable image replaces the term's timetable. Names the registered courses
 * that would leave the calendar, so a partial screenshot cannot silently drop classes.
 * `removed` null keeps the dialog closed.
 */
export function TimetableReplaceDialog({
  removed,
  onClose,
  onConfirm,
}: {
  removed: string[] | null;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
}) {
  return (
    <ConfirmDialog
      open={removed !== null}
      title="이 학기 시간표를 새 시간표로 바꿀까요?"
      description={
        removed?.length
          ? "새 시간표에 없는 과목은 수업 일정이 빠져요. 과목의 자료·요약·문제는 그대로 남아요."
          : "선택한 과목으로 이 학기 수업 일정을 다시 만들어요. 빠지는 과목은 없어요."
      }
      confirmLabel="시간표 바꾸기"
      onClose={onClose}
      onConfirm={onConfirm}
    >
      {removed && removed.length > 0 && (
        <div className="rounded-[14px] bg-[var(--color-apple-pearl)] px-4 py-3">
          <p className="text-[12.5px] wght-600 text-[var(--color-urgent-strong)]">
            시간표에서 빠지는 과목 {removed.length}개
          </p>
          <ul className="mt-2 space-y-1">
            {removed.map((name) => (
              <li
                key={name}
                className="break-words text-[14px] wght-560 text-[var(--color-apple-ink)]"
              >
                {name}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[12px] text-[var(--color-apple-muted)]">
            새 이미지에 일부 과목만 찍혔다면 취소하고 전체 시간표 이미지를 올려 주세요.
          </p>
        </div>
      )}
    </ConfirmDialog>
  );
}
