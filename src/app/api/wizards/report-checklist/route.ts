import { after, NextResponse } from "next/server";
import { ZodError, z } from "zod";
import { AI_RESERVE_USD } from "@/lib/ai-budget";
import { getOwnerId, UnauthorizedError } from "@/lib/auth";
import { markJobDone, markJobError, markJobRunning } from "@/lib/data/jobs";
import { enqueueMeteredJob } from "@/lib/data/metered-jobs";
import { guardRateLimit } from "@/lib/ratelimit";
import { logServerError } from "@/lib/server-log";
import { runReportChecklist } from "@/lib/services/report-checklist";
import { studentMessage } from "@/lib/student-error";

export const runtime = "nodejs";
export const maxDuration = 300;

const RequestSchema = z.object({
  assignmentTitle: z.string().min(1).max(120),
  /** ISO date string. 학생이 모르면 null. */
  dueAt: z.string().min(1).max(40).nullable().optional(),
  /** LMS·이메일 본문 — 30~12000자 (서비스에서 재검증). */
  noticeText: z.string().trim().min(30).max(12_000),
  extraNotes: z.string().max(2000).optional(),
});

/**
 * POST /api/wizards/report-checklist — 비동기.
 *
 * 자료 의존 X (공지 텍스트만으로 동작) → materialId=null로 jobs 등록.
 * 같은 조합 dedupe 안 함 (공지가 매번 다르므로).
 *
 * 폴링: GET /api/jobs/{jobId}
 */
export async function POST(req: Request): Promise<NextResponse> {
  let ownerId: string;
  try {
    ownerId = await getOwnerId();
  } catch (e) {
    if (e instanceof UnauthorizedError) {
      return NextResponse.json({ ok: false, error: e.message }, { status: 401 });
    }
    throw e;
  }

  const blocked = await guardRateLimit("ai", ownerId, { aiReserveUsd: AI_RESERVE_USD.wizard });
  if (blocked) return blocked;

  let body: z.infer<typeof RequestSchema>;
  try {
    const json = await req.json();
    body = RequestSchema.parse(json);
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

  const queued = await enqueueMeteredJob(
    { meter: "helper" },
    {
      ownerId,
      materialId: null,
      tool: "wizard-assignment",
      inputParams: {
        assignmentTitle: body.assignmentTitle,
        dueAt: body.dueAt ?? null,
        noticeLength: body.noticeText.length,
        noticeText: body.noticeText,
      },
    },
  );
  if (!queued.ok) return queued.response;
  const { job } = queued;

  after(async () => {
    try {
      if (!(await markJobRunning({ jobId: job.id, ownerId }))) return;
      const result = await runReportChecklist({
        ownerId,
        assignmentTitle: body.assignmentTitle,
        noticeText: body.noticeText,
        dueAt: body.dueAt ?? null,
        extraNotes: body.extraNotes,
      });

      if (!result.ok) {
        logServerError("[wizards.report-checklist] job failed", result.error);
        await markJobError({
          jobId: job.id,
          ownerId,
          errorMessage: studentMessage(
            result.error,
            "보고서 점검을 끝내지 못했어요. 다시 시도해 주세요.",
          ),
        });
        return;
      }

      await markJobDone({
        jobId: job.id,
        ownerId,
        result: { output: result.output },
        modelId: result.modelId,
        usage: result.usage,
        costUsd: result.costUsd,
      });
    } catch (e) {
      logServerError("[wizards.report-checklist] job failed", e);
      const msg = studentMessage(e, "보고서 점검을 끝내지 못했어요. 다시 시도해 주세요.");
      await markJobError({ jobId: job.id, ownerId, errorMessage: msg });
    }
  });

  return NextResponse.json({ ok: true, jobId: job.id, status: "pending" });
}
