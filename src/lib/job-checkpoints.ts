export interface JobCheckpoint {
  stage: string;
  progress: number;
  at: string;
}

export function parseJobCheckpoints(value: unknown): JobCheckpoint[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item): JobCheckpoint[] => {
    if (
      !item ||
      typeof item !== "object" ||
      typeof item.stage !== "string" ||
      typeof item.progress !== "number" ||
      !Number.isFinite(item.progress) ||
      item.progress < 0 ||
      item.progress > 100 ||
      typeof item.at !== "string" ||
      !Number.isFinite(Date.parse(item.at))
    )
      return [];
    return [{ stage: item.stage, progress: item.progress, at: item.at }];
  });
}

/** Keep the last useful processing stage visible after a terminal failure marker. */
export function lastProcessingCheckpoint(value: unknown): JobCheckpoint | null {
  return (
    parseJobCheckpoints(value).findLast(
      (item) => !["failed", "completed", "cancelled"].includes(item.stage),
    ) ?? null
  );
}

export function jobStageLabel(stage: string): string {
  return (
    {
      queued: "대기",
      "retry-queued": "자동 복구 대기",
      processing: "입력 준비",
      "rebuilding-input": "입력 복구",
      "generating-summary": "요약 생성",
      "generating-quiz": "문제 생성",
      "verifying-output": "결과 검증·저장",
      "upload-url": "업로드 URL 발급",
      "register-material": "자료 등록",
      completed: "완료",
      failed: "실패",
      cancelled: "취소",
    }[stage] ?? stage
  );
}
