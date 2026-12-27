"use client";

import plain from "@/components/plain.module.css";

/**
 * Shown when the state of a running job could not be read. The job itself may still be running or
 * done, so the first way out is to look again; starting over would pay for the same work twice.
 */
export function JobCheckError({
  error,
  onRetry,
  className = "mt-5",
}: {
  error: string | null;
  onRetry: () => void;
  className?: string;
}) {
  if (!error) return null;
  return (
    <div role="alert" className={`${className} flex flex-col items-start gap-3`}>
      <p className="break-keep text-[15px] leading-relaxed text-[var(--color-urgent-strong)]">
        만들고 있는 결과를 확인하지 못했어요. 작업은 그대로 있을 수 있으니 다시 확인해 주세요.
      </p>
      <button type="button" onClick={onRetry} className={plain.button}>
        진행 상태 다시 확인
      </button>
    </div>
  );
}
