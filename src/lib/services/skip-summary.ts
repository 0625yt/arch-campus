import "server-only";
import { markJobDone } from "@/lib/data/jobs";

/** Why an upload's summarize job only reads the file and never calls arch's AI. */
export type SkipSummaryReason = "quota";

export function readSkipSummary(value: unknown): SkipSummaryReason | null {
  return value === "quota" ? value : null;
}

/** Closes the job after its text is saved. The material stays readable without a summary. */
export async function finishWithoutSummary(opts: {
  jobId: string;
  ownerId: string;
  reason: SkipSummaryReason;
  retryCount?: number;
}): Promise<void> {
  await markJobDone({
    jobId: opts.jobId,
    ownerId: opts.ownerId,
    retryCount: opts.retryCount,
    result: { skippedSummary: opts.reason },
    modelId: "none",
    usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 },
    costUsd: 0,
  });
}
