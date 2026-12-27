import { after, NextResponse } from "next/server";
import { z } from "zod";
import { AI_RESERVE_USD } from "@/lib/ai-budget";
import { tryGetOwnerId } from "@/lib/auth";
import { CourseExamProfile, examCoverage } from "@/lib/course-exam";
import { examFail, examFailure } from "@/lib/course-exam-http";
import { getExamProfile, getExamSources } from "@/lib/data/course-exams";
import { enqueueMeteredJob } from "@/lib/data/metered-jobs";
import { guardRateLimit } from "@/lib/ratelimit";
import { runCourseExamJob } from "@/lib/services/course-exam";
import { dispatchMaterialJob } from "@/lib/services/dispatch-material-job";
import { examPlanDigest, loadExamReview } from "@/lib/services/exam-plan";

export const runtime = "nodejs";
export const maxDuration = 300;
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) return examFail("로그인이 필요해요.", 401);
  if (req.headers.get("origin") && req.headers.get("origin") !== new URL(req.url).origin)
    return examFail("서비스 화면에서 다시 요청해주세요.", 403);
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return examFail("과목 주소를 확인해주세요.", 400);
  let body: {
    revision: number;
    allowPartial: boolean;
    examId?: string | null;
    reviewId?: string;
    selectedNumbers?: number[];
    fresh: boolean;
  };
  try {
    body = z
      .object({
        revision: z.number().int().min(1),
        allowPartial: z.boolean().default(false),
        examId: z.string().uuid().nullable().optional(),
        reviewId: z.string().uuid().optional(),
        selectedNumbers: z.array(z.number().int().min(1).max(50)).min(1).max(12).optional(),
        fresh: z.boolean().default(false),
      })
      .parse(await req.json());
  } catch {
    return examFail("저장한 시험 설정을 확인해주세요.", 400);
  }
  try {
    const sources = await getExamSources(ownerId, id);
    const profile = await getExamProfile(ownerId, id, body.examId);
    if (body.revision !== profile.revision)
      return examFail("시험 설정이 바뀌었어요. 새로고침 후 다시 시도해주세요.", 409);
    const coverage = examCoverage(profile, sources.materials);
    if (!profile.items.length || !coverage.validTotal)
      return examFail("문항별 배점 합계와 총점을 확인해주세요.", 422);
    if (!body.reviewId) return examFail("저장한 조건과 자료 범위를 검토하고 확인해주세요.", 422);
    const reviewDigest = examPlanDigest(profile, sources.materials);
    const review = await loadExamReview(ownerId, id, body.reviewId, reviewDigest);
    const available = review.rows.filter((r) => r.status === "supported").map((r) => r.number);
    const selectedNumbers = [...new Set(body.selectedNumbers ?? available)];
    if (!selectedNumbers.length || selectedNumbers.some((n) => !available.includes(n)))
      return examFail("검토에서 자료가 확인된 문항만 선택해주세요.", 422);
    if (!body.selectedNumbers && available.length !== profile.items.length && !body.allowPartial)
      return examFail(
        "자료가 확인되지 않은 문항이 있어요. 보완하거나 확인된 범위만 선택해주세요.",
        422,
      );
    const blocked = await guardRateLimit("ai", ownerId, { aiReserveUsd: AI_RESERVE_USD.exam });
    if (blocked) return blocked;
    const queued = await enqueueMeteredJob(
      { meter: "question", units: selectedNumbers.length },
      {
        ownerId,
        materialId: profile.items.find((i) => selectedNumbers.includes(i.number))!.materialIds[0],
        tool: "quiz",
        inputParams: {
          courseId: id,
          examId: body.examId ?? null,
          courseExamProfile: profile,
          allowPartial: body.allowPartial,
          reviewDigest,
          selectedNumbers,
          fresh: body.fresh,
        },
      },
    );
    if (!queued.ok) return queued.response;
    const { job, isNew } = queued;
    const existing = CourseExamProfile.safeParse(job.inputParams.courseExamProfile);
    if (
      !isNew &&
      (!existing.success ||
        job.inputParams.courseId !== id ||
        job.inputParams.examId !== (body.examId ?? null) ||
        job.inputParams.reviewDigest !== reviewDigest ||
        job.inputParams.fresh !== body.fresh ||
        JSON.stringify(job.inputParams.selectedNumbers) !== JSON.stringify(selectedNumbers) ||
        job.inputParams.allowPartial !== body.allowPartial ||
        JSON.stringify(existing.data) !== JSON.stringify(profile))
    )
      return examFail(
        "같은 자료의 다른 문제 생성이 진행 중이에요. 완료 후 다시 시도해주세요.",
        409,
      );
    if (isNew)
      after(async () => {
        const dispatched = await dispatchMaterialJob({ ownerId, jobId: job.id });
        if (!dispatched) await runCourseExamJob(job);
      });
    return NextResponse.json(
      { ok: true, jobId: job.id, reused: !isNew },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    return examFailure(e);
  }
}
