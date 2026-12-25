import { OwnAiChatBody, stepOwnAiChat } from "@/lib/services/own-ai/chat";
import { handleOwnAiStep } from "@/lib/services/own-ai/route";

export const runtime = "nodejs";
export const maxDuration = 60;

export function POST(req: Request) {
  return handleOwnAiStep(req, OwnAiChatBody, stepOwnAiChat);
}
