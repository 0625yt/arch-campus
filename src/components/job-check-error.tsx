"use client";

import plain from "@/components/plain.module.css";

/**
 * Shown when the state of a running job could not be read. The job itself may still be running or
 * done, so the form stays locked and the first way out is to look again. Starting over pays for
 * the same work twice, so it happens only when the student asks for it.
 */
export function JobCheckError({
  error,
  onRetry,
  onStartOver,
  className = "mt-5",
}: {
  error: string | null;
  onRetry: () => void;
  onStartOver: () => void;
  className?: string;
}) {
  if (!error) return null;
  return (
    <div role="alert" className={`${className} flex flex-col items-start gap-3`}>
      <p className="break-keep text-[15px] leading-relaxed text-[var(--color-urgent-strong)]">
        만들고 있는 결과를 확인하지 못했어요. 작업은 그대로 있을 수 있으니 먼저 다시 확인해 주세요.
        새로 만들면 한도를 한 번 더 써요.
      </p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <button type="button" onClick={onRetry} className={plain.button}>
          진행 상태 다시 확인
        </button>
        <button type="button" onClick={onStartOver} className={plain.plainButton}>
          새로 만들기
        </button>
      </div>
    </div>
  );
}
