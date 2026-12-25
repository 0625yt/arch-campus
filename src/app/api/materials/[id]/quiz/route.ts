import { after, NextResponse } from "next/server";
import { ZodError } from "zod";
import { AI_RESERVE_USD } from "@/lib/ai-budget";
import { getOwnerId, UnauthorizedError } from "@/lib/auth";
import { markJobError, markJobRunning, recordJobCheckpoint } from "@/lib/data/jobs";
import { enqueueMeteredJob } from "@/lib/data/metered-jobs";
import { guardRateLimit } from "@/lib/ratelimit";
import { logServerError } from "@/lib/server-log";
import { runQuizGeneration } from "@/lib/services/quiz";
import { type QuizRequest, QuizRequestBody, resolveQuizRequest } from "@/lib/services/quiz-request";
import { runRecoveredMaterialJob } from "@/lib/services/recover-material-job";
import { studentMessage } from "@/lib/student-error";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * 자료 기반 퀴즈 생성 — 비동기.
 *
 * 동작:
 *  1) 자료 owner 검증
 *  2) jobs에 pending 행 등록 (같은 자료+quiz active 있으면 재사용)
 *  3) 즉시 jobId 응답
 *  4) after()의 서비스가 결과와 완료를 함께 저장하고 실패 시 markJobError
 *
 * 폴링: GET /api/jobs/{jobId}
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  let ownerId: string;
  try {
    ownerId = await getOwnerId();
  } catch (e) {
    if (e instanceof UnauthorizedError) {
      return NextResponse.json({ ok: false, error: e.message }, { status: 401 });
    }
    throw e;
  }

  const blocked = await guardRateLimit("ai", ownerId, { aiReserveUsd: AI_RESERVE_USD.quiz });
  if (blocked) return blocked;

  const { id: materialId } = await params;

  let body: QuizRequest;
  try {
    const json = await req.json();
    body = QuizRequestBody.parse(json);
  } catch (e) {
    return NextResponse.json(
      {
        ok: false,
        error: studentMessage(
          e instanceof ZodError ? e.issues[0]?.message : e,
          "입력한 내용을 다시 확인해 주세요.",
        ),
      },
      { status: 400 },
    );
  }

  const request = await resolveQuizRequest(ownerId, materialId, body);
  if (!request.ok)
    return NextResponse.json({ ok: false, error: request.error }, { status: request.status });
  if (request.kind === "exam") {
    const queued = await enqueueMeteredJob(
      { meter: "summary" },
      {
        ownerId,
        materialId: request.materialId,
        tool: "quiz",
        inputParams: { materialId: request.materialId, mode: "extract-exam" },
      },
    );
    if (!queued.ok) return queued.response;
    const { job, isNew } = queued;
    if (isNew) after(() => runRecoveredMaterialJob(job));
    return NextResponse.json({ ok: true, jobId: job.id, reused: !isNew, status: job.status });
  }
  const { primary, extras, materialsInOrder, courseDefaultRequest, count, kinds, kindCounts } =
    request;
  // 작업 큐 등록 (난이도·개수·kinds·scope·extraIds 다른 요청도 primary 자료면 1개만)
  const queued = await enqueueMeteredJob(
    { meter: "question", units: count },
    {
      ownerId,
      materialId: primary.id,
      tool: "quiz",
      inputParams: {
        materialId: primary.id,
        examId: body.examId ?? null,
        difficulty: body.difficulty,
        count,
        kinds,
        kindCounts: kindCounts ?? null,
        scope: body.scope,
        intentNote: body.intentNote,
        examInstruction: courseDefaultRequest,
        extraMaterialIds: extras.map((m) => m.id),
        style: body.style,
        paperMode: body.paperMode,
      },
    },
  );
  if (!queued.ok) return queued.response;
  const { job, isNew } = queued;

  if (!isNew) {
    const existingCounts = job.inputParams.kindCounts;
    if (
      job.inputParams.courseExamProfile ||
      (job.inputParams.examId ?? null) !== (body.examId ?? null) ||
      Number(job.inputParams.count) !== count ||
      job.inputParams.difficulty !== body.difficulty ||
      JSON.stringify(
        [...(Array.isArray(job.inputParams.kinds) ? job.inputParams.kinds : [])].sort(),
      ) !== JSON.stringify([...kinds].sort()) ||
      job.inputParams.scope !== body.scope ||
      job.inputParams.intentNote !== body.intentNote ||
      (job.inputParams.style ?? "classic") !== body.style ||
      (body.style === "paper" && (job.inputParams.paperMode ?? "mix") !== body.paperMode) ||
      job.inputParams.examInstruction !== courseDefaultRequest ||
      JSON.stringify(
        [
          ...(Array.isArray(job.inputParams.extraMaterialIds)
            ? job.inputParams.extraMaterialIds
            : []),
        ].sort(),
      ) !== JSON.stringify(extras.map((m) => m.id).sort()) ||
      (kindCounts
        ? !existingCounts ||
          Object.entries(kindCounts).some(
            ([k, v]) => (existingCounts as Record<string, unknown>)[k] !== v,
          )
        : Boolean(existingCounts))
    )
      return NextResponse.json(
        {
          ok: false,
          error: "같은 자료의 다른 구성으로 문제를 만드는 중이에요. 완료 후 다시 시도해주세요.",
        },
        { status: 409 },
      );
    return NextResponse.json({ ok: true, jobId: job.id, reused: true, status: job.status });
  }

  after(async () => {
    try {
      if (!(await markJobRunning({ jobId: job.id, ownerId }))) return;
      await recordJobCheckpoint({
        jobId: job.id,
        ownerId,
        stage: "generating-quiz",
        progress: 45,
      });
      const result = await runQuizGeneration({
        jobExecution: { jobId: job.id, retryCount: 0 },
        ownerId,
        courseId: primary.course_id ?? null,
        materials: materialsInOrder.map((m) => ({
          materialId: m.id,
          title: m.title,
          type: m.type,
          fullText: m.full_text ?? "",
          pageCount: m.page_count ?? null,
          mimeType: m.mime_type ?? null,
        })),
        parserWarnings: [],
        difficulty: body.difficulty,
        requestedCount: count,
        kinds,
        kindCounts,
        scope: body.scope,
        intentNote: body.intentNote,
        examInstruction: courseDefaultRequest,
        style: body.style,
        paperMode: body.paperMode,
      });

      if (!result.ok) {
        logServerError("[materials.quiz] job failed", result.error);
        await markJobError({
          jobId: job.id,
          ownerId,
          errorMessage: studentMessage(result.error, "문제를 만들지 못했어요. 다시 시도해 주세요."),
        });
        return;
      }
    } catch (e) {
      logServerError("[materials.quiz] job failed", e);
      const msg = studentMessage(e, "문제를 만들지 못했어요. 다시 시도해 주세요.");
      await markJobError({ jobId: job.id, ownerId, errorMessage: msg });
    }
  });

  return NextResponse.json({ ok: true, jobId: job.id, reused: false, status: "pending" });
}
