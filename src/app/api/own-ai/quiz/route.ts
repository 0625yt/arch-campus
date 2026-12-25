import { OwnAiQuizBody, stepOwnAiQuiz } from "@/lib/services/own-ai/quiz";
import { handleOwnAiStep } from "@/lib/services/own-ai/route";

export const runtime = "nodejs";
export const maxDuration = 60;

export function POST(req: Request) {
  return handleOwnAiStep(req, OwnAiQuizBody, stepOwnAiQuiz);
}
