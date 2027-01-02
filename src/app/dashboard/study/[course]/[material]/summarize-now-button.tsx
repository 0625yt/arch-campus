"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AiSourceToggle } from "@/components/ai-source-toggle";
import { AllowanceNote, refreshAllowance } from "@/components/allowance-note";
import { JobCheckError } from "@/components/job-check-error";
import { OperationReport } from "@/components/operation-report";
import plain from "@/components/plain.module.css";
import { SoftLoader } from "@/components/soft-loader";
import { clientErrorMessage } from "@/lib/client-error";
import { useJob } from "@/lib/hooks/use-job";
import type { SummaryStyle } from "@/lib/material-policy";
import {
  cancelOwnAiTask,
  dismissOwnAiTask,
  ownAiStageLabel,
  retryOwnAiTask,
  startOwnAiTask,
} from "@/lib/own-ai/tasks";
import { useOwnAi, useOwnAiTask } from "@/lib/own-ai/use-own-ai";
import type { SummaryScope } from "@/lib/summary-scope";

/**
 * "요약 만들기" — 비동기.
 *
 * 흐름:
 *   1) POST /api/materials/{id}/summarize → 즉시 { jobId }
 *   2) useJob(jobId)가 1.5초 간격 폴링
 *   3) status=done이면 router.refresh()로 서버 컴포넌트 다시 로드
 *
 * 작업 중 사용자가 다른 페이지로 나가도 백그라운드에서 계속 진행됨.
 * 페이지로 돌아오면 server-side에서 자료의 summary_payload를 직접 읽어 보임 (jobId 안 잡혀도 OK).
 */
export function SummarizeNowButton({
  materialId,
  styles,
  summaryScope = "full",
  intentNote,
}: {
  materialId: string;
  /** picker에서 고른 스타일 코드들. 없으면 server가 기존 동작 (자동 판단). */
  styles?: SummaryStyle[];
  summaryScope?: SummaryScope;
  /** 의도 조정 한 줄 요청. 자료 안 강조 조정만 — 서버/프롬프트 가드가 자료 밖 생성 거부. */
  intentNote?: string;
}) {
  const router = useRouter();
  const submittingRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const { job, error: pollError, retry } = useJob(jobId);
  const ownAi = useOwnAi();
  // Found by material, so a summary queued at upload shows up here too.
  const ownTask = useOwnAiTask("summary", materialId);

  async function handle() {
    if (ownAi.active) {
      setSubmitError(null);
      setJobId(null);
      void startOwnAiTask({
        kind: "summary",
        materialId,
        title: "요약",
        body: { materialId, styles: styles ?? [], intentNote: intentNote ?? "", summaryScope },
      });
      return;
    }
    if (ownTask) dismissOwnAiTask(ownTask.id);
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      // styles 빈 배열이어도 일관되게 body 보냄 — 서버는 어차피 같은 결과 (styles=[])
      const res = await fetch(`/api/materials/${materialId}/summarize`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ styles: styles ?? [], intentNote: intentNote ?? "", summaryScope }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        jobId?: string;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.jobId) {
        setSubmitError(json.error ?? "요약 시작에 실패했어요.");
        return;
      }
      setJobId(json.jobId);
    } catch (e) {
      setSubmitError(clientErrorMessage(e, "연결이 잠깐 끊겼어요. 다시 시도해 주세요."));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
      refreshAllowance();
    }
  }

  useEffect(() => {
    if (job?.status === "done") router.refresh();
    // A failed job gives its unit back.
    if (job?.status === "done" || job?.status === "error") refreshAllowance();
  }, [job?.status, router]);

  const ownTaskId = ownTask?.id;
  const ownStatus = ownTask?.status;
  useEffect(() => {
    if (ownStatus !== "done" || !ownTaskId) return;
    dismissOwnAiTask(ownTaskId);
    router.refresh();
  }, [ownStatus, ownTaskId, router]);

  const ownRunning = ownStatus === "active";
  const isRunning =
    ownRunning ||
    submitting ||
    Boolean(jobId && (job?.status === "pending" || job?.status === "running" || !job));
  const ownError = ownStatus === "error" ? (ownTask?.error ?? null) : null;
  const isError = job?.status === "error" || submitError !== null || ownError !== null;

  const label =
    ownRunning && ownTask
      ? ownAiStageLabel(ownTask)
      : submitting
        ? "요청 중…"
        : !jobId
          ? "요약 만들기"
          : job?.status === "done"
            ? "요약 다시 만들기"
            : job?.status === "error"
              ? "요약 다시 시도"
              : "요약 만드는 중… 다른 메뉴 가도 돼요";

  const errorMsg = ownError ?? submitError ?? (job?.status === "error" ? job.errorMessage : null);

  return (
    <div className="flex flex-col items-center gap-2">
      <AiSourceToggle
        disabled={isRunning}
        className="mb-2 max-w-[460px] text-center [&>div]:mx-auto"
      />
      <button
        type="button"
        onClick={handle}
        disabled={Boolean(isRunning) || ownAi.checking}
        className={plain.main}
      >
        {isRunning && <Spinner />}
        {label}
      </button>
      {!ownAi.active && !isRunning && (
        <AllowanceNote
          meter="summary"
          className="text-[15px] wght-450 tabular-nums text-[var(--color-apple-muted)]"
        />
      )}
      <JobCheckError
        error={pollError}
        onRetry={retry}
        onStartOver={() => setJobId(null)}
        className="items-center text-center"
      />
      {isError && errorMsg && (
        <p className="text-[16px] wght-450 text-[var(--color-urgent-strong)]">{errorMsg}</p>
      )}
      {ownError && ownTask && (
        <button
          type="button"
          onClick={() => retryOwnAiTask(ownTask.id)}
          className={plain.plainButton}
        >
          하던 작업 이어서 하기
        </button>
      )}
      {job?.status === "error" && (
        <OperationReport key={job.id} context={{ source: "job", jobId: job.id }} />
      )}
      {ownRunning && ownTask && (
        <>
          <p className="text-[16px] wght-450 text-[var(--color-apple-muted)]">
            다른 메뉴로 가도 이어져요. 앱은 켜 두세요.
          </p>
          <button
            type="button"
            onClick={() => cancelOwnAiTask(ownTask.id)}
            className={plain.plainButton}
          >
            취소
          </button>
        </>
      )}
      {isRunning && !ownRunning && (
        <p className="text-[16px] wght-450 text-[var(--color-apple-muted)]">
          백그라운드에서 진행 중이에요. 이 페이지를 떠나도 이어집니다.
        </p>
      )}
    </div>
  );
}

function Spinner() {
  return <SoftLoader size={14} label="진행 중" />;
}
