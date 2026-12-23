import { after, NextResponse } from "next/server";
import { z } from "zod";
import { AI_RESERVE_USD } from "@/lib/ai-budget";
import { REPORT_TYPES } from "@/lib/assignment-types";
import { WorkspaceDraftFields } from "@/lib/assignment-workspace";
import { getOwnerId, UnauthorizedError } from "@/lib/auth";
import { enqueueJob, markJobDone, markJobError, markJobRunning } from "@/lib/data/jobs";
import { guardRateLimit } from "@/lib/ratelimit";
import { type ReportAudience, runReportStructure } from "@/lib/services/report-structure";
import { loadWizardMaterials, WizardMaterialIds } from "@/lib/services/wizard-sources";
import { WIZARD_NOTES_LIMIT, WIZARD_RUBRIC_LIMIT } from "@/lib/wizard-limits";

export const runtime = "nodejs";
export const maxDuration = 300;

const AUDIENCE: ReportAudience[] = ["교수님", "조교", "학우 발표용"];

const RequestSchema = z.object({
  ...WorkspaceDraftFields,
  conversationTool: z.literal("assignment").optional(),
  topic: z.string().min(1).max(200),
  reportType: z.enum(REPORT_TYPES),
  targetPages: z.number().min(1).max(20),
  audience: z.enum(AUDIENCE as [ReportAudience, ...ReportAudience[]]),
  constraints: z.string().max(WIZARD_RUBRIC_LIMIT).optional(),
  notes: z.string().max(WIZARD_NOTES_LIMIT).optional(),
  materialIds: WizardMaterialIds,
});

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
      { ok: false, error: `입력 검증 실패: ${e instanceof Error ? e.message : String(e)}` },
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

  const { job } = await enqueueJob({
    ownerId,
    materialId: null,
    tool: "report-structure",
    inputParams: {
      topic: body.topic,
      reportType: body.reportType,
      targetPages: body.targetPages,
      audience: body.audience,
      constraints: body.assignmentRubric ?? body.constraints ?? null,
      additionalRequest: body.additionalRequest ?? null,
      outputMode: body.outputMode ?? null,
      notes: body.notes ?? null,
      conversationTool: body.conversationTool ?? null,
      materialIds: body.materialIds,
    },
  });

  after(async () => {
    try {
      if (!(await markJobRunning({ jobId: job.id, ownerId }))) return;
      const result = await runReportStructure({
        ownerId,
        topic: body.topic,
        reportType: body.reportType,
        targetPages: body.targetPages,
        audience: body.audience,
        constraints: body.assignmentRubric ?? body.constraints,
        additionalRequest: body.additionalRequest,
        outputMode: body.outputMode,
        notes: body.notes,
        materials: [...selected.materials, ...(body.workspaceSources ?? [])],
      });

      if (!result.ok) {
        await markJobError({ jobId: job.id, ownerId, errorMessage: result.error });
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
      const msg = e instanceof Error ? e.message : String(e);
      await markJobError({ jobId: job.id, ownerId, errorMessage: msg });
    }
  });

  return NextResponse.json({ ok: true, jobId: job.id, status: "pending" });
}
