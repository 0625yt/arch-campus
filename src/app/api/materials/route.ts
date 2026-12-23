import { NextResponse } from "next/server";
import { getExamProfile } from "@/lib/data/course-exams";
import { markJobDone, markJobError, markJobRunning, recordJobCheckpoint } from "@/lib/data/jobs";
import { resolveQuizComposition } from "@/lib/quiz-composition";
import { logServerError } from "@/lib/server-log";
import { runExamExtract } from "@/lib/services/exam-extract";
import { type Difficulty, runQuizGeneration } from "@/lib/services/quiz";
import { runSummarize } from "@/lib/services/summarize";
import { studentMessage } from "@/lib/student-error";
import type { SummaryScope } from "@/lib/summary-scope";

export const runtime = "nodejs";
export const maxDuration = 300;

interface PipelineErr {
  ok: false;
  error: string;
  reason?: string;
}

/**
 * @deprecated 2026-05-31 — multipart 단일 업로드는 더 이상 지원하지 않음.
 *
 * 새 흐름: upload-url → 클라가 직접 PUT → finalize / finalize-merged.
 * 본 핸들러는 410 Gone — 외부에서 잘못 호출해도 새 엔드포인트로 안내.
 * runSummarizeJob·runQuizJob·stripExt는 finalize·finalize-merged가 재사용 중이라 유지.
 */
export async function POST(_req: Request): Promise<NextResponse<PipelineErr>> {
  return NextResponse.json(
    {
      ok: false,
      error:
        "이 엔드포인트는 더 이상 지원하지 않아요. /api/materials/upload-url → PUT → /api/materials/finalize 흐름을 사용해주세요.",
      reason: "deprecated",
    },
    { status: 410 },
  );
}

export async function runSummarizeJob(opts: {
  jobId: string;
  ownerId: string;
  materialId: string;
  title: string;
  type: string;
  fullText: string;
  sanitizedText: string;
  pageCount: number | null;
  parserWarnings: string[];
  /** 업로드 시 사용자가 입력한 한 줄 요청 — 첫 요약부터 반영. 120자 cap은 라우트에서. */
  intentNote?: string;
  summaryScope?: SummaryScope;
}): Promise<void> {
  try {
    if (!(await markJobRunning({ jobId: opts.jobId, ownerId: opts.ownerId }))) return;
    await recordJobCheckpoint({
      jobId: opts.jobId,
      ownerId: opts.ownerId,
      stage: "generating-summary",
      progress: 45,
    });
    const result = await runSummarize({
      jobExecution: { jobId: opts.jobId, retryCount: 0 },
      ownerId: opts.ownerId,
      materialId: opts.materialId,
      title: opts.title,
      type: opts.type,
      fullText: opts.fullText,
      sanitizedText: opts.sanitizedText,
      pageCount: opts.pageCount,
      parserWarnings: opts.parserWarnings,
      intentNote: opts.intentNote,
      summaryScope: opts.summaryScope,
    });
    if (!result.ok) {
      logServerError("[materials.summary-job] failed", result.error);
      await markJobError({
        jobId: opts.jobId,
        ownerId: opts.ownerId,
        errorMessage: studentMessage(result.error, "요약을 만들지 못했어요. 다시 시도해 주세요."),
      });
      return;
    }
  } catch (e) {
    logServerError("[materials.summary-job] failed", e);
    await markJobError({
      jobId: opts.jobId,
      ownerId: opts.ownerId,
      errorMessage: studentMessage(e, "요약을 만들지 못했어요. 다시 시도해 주세요."),
    });
  }
}

export async function runQuizJob(opts: {
  jobId: string;
  ownerId: string;
  materialId: string;
  courseId: string | null;
  title: string;
  type: string;
  fullText: string;
  sanitizedText: string;
  pageCount: number | null;
  mimeType?: string | null;
  parserWarnings: string[];
  difficulty: Difficulty;
  requestedCount: number;
}): Promise<void> {
  try {
    if (!(await markJobRunning({ jobId: opts.jobId, ownerId: opts.ownerId }))) return;
    await recordJobCheckpoint({
      jobId: opts.jobId,
      ownerId: opts.ownerId,
      stage: "generating-quiz",
      progress: 45,
    });
    if (opts.type === "exam") {
      const extracted = await runExamExtract({
        ownerId: opts.ownerId,
        materialId: opts.materialId,
        courseId: opts.courseId,
        title: opts.title,
        fullText: opts.fullText,
        sanitizedText: opts.sanitizedText,
        pageCount: opts.pageCount,
        jobExecution: { id: opts.jobId, retryCount: 0 },
      });
      if (!extracted.ok) throw new Error(extracted.error);
      if (!extracted.quizId)
        throw new Error("자료에서 기출문제를 찾지 못했어요. 자료 종류와 본문을 확인해주세요.");
      await markJobDone({
        jobId: opts.jobId,
        ownerId: opts.ownerId,
        result: { quizId: extracted.quizId, extracted: extracted.result },
        modelId: extracted.modelId,
        usage: extracted.usage,
        costUsd: extracted.costUsd,
      });
      return;
    }
    const profile = opts.courseId ? await getExamProfile(opts.ownerId, opts.courseId) : null;
    const composition = profile?.questionComposition
      ? resolveQuizComposition(profile.questionComposition)
      : null;
    if (composition && !composition.ok) throw new Error(composition.error);
    const result = await runQuizGeneration({
      jobExecution: { jobId: opts.jobId, retryCount: 0 },
      ownerId: opts.ownerId,
      courseId: opts.courseId,
      materials: [
        {
          materialId: opts.materialId,
          title: opts.title,
          type: opts.type,
          fullText: opts.sanitizedText,
          pageCount: opts.pageCount,
          mimeType: opts.mimeType ?? null,
        },
      ],
      parserWarnings: opts.parserWarnings,
      difficulty: opts.difficulty,
      requestedCount: composition?.ok ? composition.total : opts.requestedCount,
      kinds: composition?.ok ? composition.kinds : undefined,
      kindCounts: composition?.ok ? composition.counts : undefined,
      examInstruction: profile?.defaultRequest ?? "",
    });
    if (!result.ok) {
      logServerError("[materials.quiz-job] failed", result.error);
      await markJobError({
        jobId: opts.jobId,
        ownerId: opts.ownerId,
        errorMessage: studentMessage(result.error, "문제를 만들지 못했어요. 다시 시도해 주세요."),
      });
      return;
    }
  } catch (e) {
    logServerError("[materials.quiz-job] failed", e);
    await markJobError({
      jobId: opts.jobId,
      ownerId: opts.ownerId,
      errorMessage: studentMessage(e, "문제를 만들지 못했어요. 다시 시도해 주세요."),
    });
  }
}

export function stripExt(name: string): string {
  return name.replace(/\.[^.]+$/, "");
}
