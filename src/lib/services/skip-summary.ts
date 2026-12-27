import "server-only";
import { markJobDone } from "@/lib/data/jobs";

/** Why an upload ends without a server-made summary. */
export type SkipSummaryReason = "own-ai" | "quota";

export function readSkipSummary(value: unknown): SkipSummaryReason | null {
  return value === "own-ai" || value === "quota" ? value : null;
}

/** Closes the upload's summary job once the text is stored, without calling a paid model. */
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
