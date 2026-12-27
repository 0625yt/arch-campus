import { after, NextResponse } from "next/server";
import { ZodError, z } from "zod";
import { AI_RESERVE_USD } from "@/lib/ai-budget";
import { getOwnerId, UnauthorizedError } from "@/lib/auth";
import { markJobDone, markJobError, markJobRunning } from "@/lib/data/jobs";
import { enqueueMeteredJob } from "@/lib/data/metered-jobs";
import { guardDraftHelper } from "@/lib/plan-quota";
import { guardRateLimit } from "@/lib/ratelimit";
import { logServerError } from "@/lib/server-log";
import { runBookReview } from "@/lib/services/book-review";
import { studentMessage } from "@/lib/student-error";

export const runtime = "nodejs";
export const maxDuration = 300;

const RequestSchema = z.object({
  bookTitle: z.string().min(1).max(120),
  bookAuthor: z.string().max(80).default(""),
  notes: z.array(z.string().min(1).max(600)).min(1).max(8),
  feeling: z.string().max(200).optional(),
  lengthHint: z.enum(["short", "medium", "long"]).optional(),
});

/**
 * POST /api/wizards/book-review — 비동기.
 *
 * jobs 테이블에 등록 → jobId 반환 → after()에서 runBookReview 실행.
 * 폴링: GET /api/jobs/{jobId} 에서 result.output 받기.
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

  const notIncluded = await guardDraftHelper(ownerId);
  if (notIncluded) return notIncluded;
  const blocked = await guardRateLimit("ai", ownerId, { aiReserveUsd: AI_RESERVE_USD.wizard });
  if (blocked) return blocked;

  let body: z.infer<typeof RequestSchema>;
  try {
    body = RequestSchema.parse(await req.json());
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
      tool: "book-review",
      inputParams: {
        bookTitle: body.bookTitle,
        bookAuthor: body.bookAuthor,
        notes: body.notes,
        feeling: body.feeling ?? null,
        lengthHint: body.lengthHint ?? "medium",
      },
    },
  );
  if (!queued.ok) return queued.response;
  const { job } = queued;

  after(async () => {
    try {
      if (!(await markJobRunning({ jobId: job.id, ownerId }))) return;

      const result = await runBookReview({
        ownerId,
        bookTitle: body.bookTitle,
        bookAuthor: body.bookAuthor,
        notes: body.notes,
        feeling: body.feeling,
        lengthHint: body.lengthHint,
      });

      if (!result.ok) {
        logServerError("[wizards.book-review] job failed", result.error);
        await markJobError({
          jobId: job.id,
          ownerId,
          errorMessage: studentMessage(
            result.error,
            "독후감 초안을 만들지 못했어요. 다시 시도해 주세요.",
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
      logServerError("[wizards.book-review] job failed", e);
      const msg = studentMessage(e, "독후감 초안을 만들지 못했어요. 다시 시도해 주세요.");
      await markJobError({ jobId: job.id, ownerId, errorMessage: msg });
    }
  });

  return NextResponse.json({ ok: true, jobId: job.id, status: "pending" });
}
