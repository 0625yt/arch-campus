import { NextResponse } from "next/server";
import { AI_RESERVE_USD } from "@/lib/ai-budget";
import { AssignmentChatRequest } from "@/lib/assignment-chat";
import { getOwnerId, UnauthorizedError } from "@/lib/auth";
import { ProviderBillingError } from "@/lib/llm-efficiency";
import { withPlanUsage } from "@/lib/plan-quota";
import { guardRateLimit } from "@/lib/ratelimit";
import { runAssignmentChat } from "@/lib/services/assignment-chat";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(request: Request) {
  let ownerId: string;
  try {
    ownerId = await getOwnerId();
  } catch (error) {
    if (error instanceof UnauthorizedError)
      return NextResponse.json({ error: "로그인이 필요해요." }, { status: 401 });
    throw error;
  }
  if (Number(request.headers.get("content-length")) > 2_200_000)
    return NextResponse.json({ error: "연결한 자료 범위를 줄여 주세요." }, { status: 413 });

  const body = AssignmentChatRequest.safeParse(await request.json().catch(() => undefined));
  if (!body.success)
    return NextResponse.json(
      { error: "질문이나 연결한 자료를 다시 확인해 주세요." },
      { status: 400 },
    );

  const blocked = await guardRateLimit("ai", ownerId, { aiReserveUsd: AI_RESERVE_USD.chat });
  if (blocked) return blocked;
  try {
    return await withPlanUsage(ownerId, [{ meter: "chat" }], async () =>
      NextResponse.json({ reply: await runAssignmentChat(ownerId, body.data) }),
    );
  } catch (error) {
    if (error instanceof ProviderBillingError)
      return NextResponse.json({ error: error.message }, { status: 502 });
    console.warn(
      "[assignment-chat] response failed",
      error instanceof Error ? error.name : typeof error,
    );
    return NextResponse.json(
      { error: "과제 채팅 답변을 만들지 못했어요. 입력은 그대로 남아 있어요." },
      { status: 502 },
    );
  }
}
