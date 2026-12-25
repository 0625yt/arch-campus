import { after, NextResponse } from "next/server";
import { ZodError, z } from "zod";
import { AI_RESERVE_USD } from "@/lib/ai-budget";
import {
  PRESENTATION_MINUTES,
  PRESENTATION_SLIDE_COUNT,
  WorkspaceDraftFields,
} from "@/lib/assignment-workspace";
import { getOwnerId, UnauthorizedError } from "@/lib/auth";
import { markJobDone, markJobError, markJobRunning } from "@/lib/data/jobs";
import { enqueueMeteredJob } from "@/lib/data/metered-jobs";
import { guardRateLimit } from "@/lib/ratelimit";
import { logServerError } from "@/lib/server-log";
import {
  type PresentationAudience,
  type PresentationGoal,
  runPresentation,
} from "@/lib/services/presentation";
import { loadWizardMaterials, WizardMaterialIds } from "@/lib/services/wizard-sources";
import { studentMessage } from "@/lib/student-error";
import { WIZARD_NOTES_LIMIT, WIZARD_RUBRIC_LIMIT } from "@/lib/wizard-limits";

export const runtime = "nodejs";
export const maxDuration = 300;

const AUDIENCE: PresentationAudience[] = ["교수님", "동기", "신입생", "외부"];
const GOAL: PresentationGoal[] = ["이해", "설득", "공유", "토론 유도"];

const RequestSchema = z.object({
  ...WorkspaceDraftFields,
  conversationTool: z.literal("assignment").optional(),
  topic: z.string().min(1).max(200),
  audience: z.enum(AUDIENCE as [PresentationAudience, ...PresentationAudience[]]),
  durationMin: PRESENTATION_MINUTES,
  slideCount: PRESENTATION_SLIDE_COUNT.optional(),
  goal: z.enum(GOAL as [PresentationGoal, ...PresentationGoal[]]),
  constraints: z.string().max(WIZARD_RUBRIC_LIMIT).optional(),
  notes: z.string().max(WIZARD_NOTES_LIMIT).optional(),
  materialIds: WizardMaterialIds,
});

/**
 * POST /api/wizards/presentation — 비동기.
 *
 * jobs 테이블에 presentation 작업 등록 → 즉시 jobId 반환 → after()에서 실행.
 * material_id는 null (자료가 0~N개라 단일 PK 못 박음. input_params.materialIds로 저장).
 *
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

  if (body.materialIds.length + (body.workspaceSources?.length ?? 0) > 8) {
    return NextResponse.json(
      { ok: false, error: "참고 자료를 8개까지 연결할 수 있어요." },
      { status: 400 },
    );
  }
  const selected = await loadWizardMaterials(ownerId, body.materialIds);
  if (!selected.ok) {
    return NextResponse.json({ ok: false, error: selected.error }, { status: selected.status });
  }

  const queued = await enqueueMeteredJob(
    { meter: "helper" },
    {
      ownerId,
      materialId: null,
      tool: "presentation",
      inputParams: {
        topic: body.topic,
        audience: body.audience,
        durationMin: body.durationMin,
        slideCount: body.slideCount ?? null,
        goal: body.goal,
        constraints: body.assignmentRubric ?? body.constraints ?? null,
        additionalRequest: body.additionalRequest ?? null,
        outputMode: body.outputMode ?? null,
        notes: body.notes ?? null,
        conversationTool: body.conversationTool ?? null,
        materialIds: body.materialIds,
      },
    },
  );
  if (!queued.ok) return queued.response;
  const { job } = queued;

  after(async () => {
    try {
      if (!(await markJobRunning({ jobId: job.id, ownerId }))) return;

      const result = await runPresentation({
        ownerId,
        topic: body.topic,
        audience: body.audience,
        durationMin: body.durationMin,
        slideCount: body.slideCount,
        goal: body.goal,
        constraints: body.assignmentRubric ?? body.constraints,
        additionalRequest: body.additionalRequest,
        outputMode: body.outputMode,
        notes: body.notes,
        materials: [...selected.materials, ...(body.workspaceSources ?? [])],
      });

      if (!result.ok) {
        logServerError("[wizards.presentation] job failed", result.error);
        await markJobError({
          jobId: job.id,
          ownerId,
          errorMessage: studentMessage(
            result.error,
            "발표 대본을 만들지 못했어요. 다시 시도해 주세요.",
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
      logServerError("[wizards.presentation] job failed", e);
      const msg = studentMessage(e, "발표 대본을 만들지 못했어요. 다시 시도해 주세요.");
      await markJobError({ jobId: job.id, ownerId, errorMessage: msg });
    }
  });

  return NextResponse.json({ ok: true, jobId: job.id, status: "pending" });
}
