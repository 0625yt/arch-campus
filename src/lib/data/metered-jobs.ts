import "server-only";
import { randomUUID } from "node:crypto";
import { enqueueJob, type JobView } from "@/lib/data/jobs";
import { claimPlanUsage, type QuotaItem, type QuotaResult } from "@/lib/plan-quota";

/**
 * Claims the plan allowance, then registers the job that uses it. The claim carries the job id,
 * so the database refunds it when the job fails, whoever closes the job. Joining a job that is
 * already running costs nothing.
 */
export async function enqueueMeteredJob(
  item: Omit<QuotaItem, "jobId" | "partial">,
  job: Omit<Parameters<typeof enqueueJob>[0], "id">,
): Promise<{ ok: true; job: JobView; isNew: boolean } | Extract<QuotaResult, { ok: false }>> {
  const jobId = randomUUID();
  const quota = await claimPlanUsage(job.ownerId, [{ ...item, jobId }]);
  if (!quota.ok) return quota;
  try {
    const result = await enqueueJob({ ...job, id: jobId });
    if (!result.isNew) await quota.claim.release();
    return { ok: true, ...result };
  } catch (error) {
    await quota.claim.release();
    throw error;
  }
}
