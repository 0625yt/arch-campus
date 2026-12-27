import { handleOwnAiStep } from "@/lib/services/own-ai/route";
import { OwnAiSummaryBody, stepOwnAiSummary } from "@/lib/services/own-ai/summary";

export const runtime = "nodejs";
export const maxDuration = 60;

export function POST(req: Request) {
  return handleOwnAiStep(req, OwnAiSummaryBody, stepOwnAiSummary);
}
