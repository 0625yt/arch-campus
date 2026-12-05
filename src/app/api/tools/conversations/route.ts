import { NextResponse } from "next/server";
import { z } from "zod";
import { tryGetOwnerId } from "@/lib/auth";
import { listToolThreads } from "@/lib/data/tool-conversations";
import { ConversationToolKey } from "@/lib/tool-conversations";

export async function GET(request: Request) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) return NextResponse.json({ error: "로그인이 필요해요." }, { status: 401 });
  const query = new URL(request.url).searchParams;
  const tool = ConversationToolKey.safeParse(query.get("tool"));
  const offset = z.coerce
    .number()
    .int()
    .min(0)
    .max(3000)
    .safeParse(query.get("offset") ?? 0);
  if (!tool.success || !offset.success)
    return NextResponse.json({ error: "도구를 다시 선택해 주세요." }, { status: 400 });
  try {
    return NextResponse.json(await listToolThreads(ownerId, tool.data, offset.data));
  } catch {
    return NextResponse.json({ error: "대화 목록을 불러오지 못했어요." }, { status: 503 });
  }
}
