import { NextResponse } from "next/server";
import { z } from "zod";
import { tryGetOwnerId } from "@/lib/auth";
import {
  listToolTurns,
  loadToolJob,
  loadToolThread,
  loadToolThreadStatus,
  storedToolFiles,
  storedToolPlan,
  toolThread,
} from "@/lib/data/tool-conversations";
import { ConversationToolKey } from "@/lib/tool-conversations";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) return NextResponse.json({ error: "로그인이 필요해요." }, { status: 401 });
  const query = new URL(request.url).searchParams;
  const tool = ConversationToolKey.safeParse(query.get("tool"));
  const id = z.uuid().safeParse((await params).id);
  const before = z.iso
    .datetime({ offset: true })
    .optional()
    .safeParse(query.get("before") ?? undefined);
  if (!tool.success || !id.success || !before.success)
    return NextResponse.json({ error: "대화 주소를 확인해 주세요." }, { status: 400 });
  try {
    // Polling while a reply or job runs: the job and a change signature, no replies or file texts.
    if (query.get("view") === "status") {
      const status = await loadToolThreadStatus(ownerId, tool.data, id.data);
      if (!status) return NextResponse.json({ error: "대화를 찾을 수 없어요." }, { status: 404 });
      return NextResponse.json(status);
    }
    const thread = await loadToolThread(ownerId, tool.data, id.data);
    if (!thread) return NextResponse.json({ error: "대화를 찾을 수 없어요." }, { status: 404 });
    const turns = await listToolTurns(ownerId, thread.id, before.data);
    if (before.data) return NextResponse.json(turns);
    return NextResponse.json({
      thread: toolThread(thread),
      ...turns,
      files: storedToolFiles(thread),
      plan: storedToolPlan(thread),
      job: await loadToolJob(ownerId, thread.job_id),
    });
  } catch {
    return NextResponse.json({ error: "대화를 불러오지 못했어요." }, { status: 503 });
  }
}
