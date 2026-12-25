import { NextResponse } from "next/server";
import { z } from "zod";
import { AI_RESERVE_USD } from "@/lib/ai-budget";
import { AssignmentChatReply, AssignmentChatRequest } from "@/lib/assignment-chat";
import { tryGetOwnerId } from "@/lib/auth";
import {
  firstToolTurn,
  listToolTurns,
  loadToolJob,
  loadToolThread,
  storedToolFiles,
  storedToolPlan,
  toolThread,
} from "@/lib/data/tool-conversations";
import { ProviderBillingError } from "@/lib/llm-efficiency";
import { claimPlanUsage } from "@/lib/plan-quota";
import { guardRateLimit } from "@/lib/ratelimit";
import { runAssignmentChat } from "@/lib/services/assignment-chat";
import { toolPromptHistory } from "@/lib/services/tool-prompt-history";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";
import { ConversationToolKey, toolLabels } from "@/lib/tool-conversations";

export const runtime = "nodejs";
export const maxDuration = 120;

const input = z
  .object({
    tool: ConversationToolKey,
    turnId: z.uuid(),
    prompt: z.string().trim().min(1).max(3800),
    mode: AssignmentChatRequest.shape.mode,
    answerFormat: AssignmentChatRequest.shape.answerFormat,
    files: AssignmentChatRequest.shape.files.optional(),
    custom: AssignmentChatRequest.shape.custom,
  })
  .strict()
  .refine((data) => data.mode !== "finish" || data.prompt.length <= 1200);

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) return NextResponse.json({ error: "로그인이 필요해요." }, { status: 401 });
  if (Number(request.headers.get("content-length")) > 2_200_000)
    return NextResponse.json({ error: "연결한 자료 범위를 줄여 주세요." }, { status: 413 });
  const id = z.uuid().safeParse((await params).id);
  const body = input.safeParse(await request.json().catch(() => null));
  if (!id.success || !body.success)
    return NextResponse.json({ error: "질문과 첨부 자료를 다시 확인해 주세요." }, { status: 400 });
  const { tool, turnId, prompt, mode } = body.data;
  const db = getAdminSupabase();
  const blocked = await guardRateLimit("ai", ownerId, { aiReserveUsd: AI_RESERVE_USD.chat });
  if (blocked) return blocked;

  const started = await db.rpc("start_tool_conversation_turn", {
    p_owner: ownerId,
    p_tool: tool,
    p_thread: id.data,
    p_turn: turnId,
    p_mode: mode,
    p_prompt: prompt,
  });
  if (started.error)
    return NextResponse.json({ error: "질문을 저장하지 못했어요." }, { status: 503 });
  if (started.data === "missing")
    return NextResponse.json({ error: "대화를 찾을 수 없어요." }, { status: 404 });
  if (started.data === "busy" || started.data === "conflict")
    return NextResponse.json(
      { error: "이 대화에서 다른 답변을 작성 중이에요. 잠시 뒤 다시 확인해 주세요." },
      { status: 409 },
    );

  const finish = (reply: Json, plan: Json, files: Json) =>
    db.rpc("finish_tool_conversation_turn", {
      p_owner: ownerId,
      p_thread: id.data,
      p_turn: turnId,
      p_reply: reply,
      p_plan: plan,
      p_files: files,
    });
  let refund: (() => Promise<void>) | null = null;
  try {
    const thread = await loadToolThread(ownerId, tool, id.data);
    if (!thread) return NextResponse.json({ error: "대화를 찾을 수 없어요." }, { status: 404 });
    if (started.data === "done") {
      const { data } = await db
        .from("tool_conversation_turns")
        .select("reply")
        .eq("id", turnId)
        .eq("thread_id", thread.id)
        .eq("owner_id", ownerId)
        .maybeSingle();
      const prior = AssignmentChatReply.safeParse(data?.reply);
      if (!prior.success) throw new Error("missing cached reply");
      return NextResponse.json({ thread: toolThread(thread), reply: prior.data });
    }
    const [{ turns }, first, job] = await Promise.all([
      listToolTurns(ownerId, thread.id),
      firstToolTurn(ownerId, thread.id),
      loadToolJob(ownerId, thread.job_id),
    ]);
    const priorFiles = storedToolFiles(thread).map(({ role, source }) => ({ ...source, role }));
    const files = body.data.files ?? priorFiles;
    const priorPlan = storedToolPlan(thread);
    const unchanged =
      files.length === priorFiles.length &&
      files.every((file, index) => {
        const previous = priorFiles[index];
        return (
          file.id === previous.id &&
          file.role === previous.role &&
          file.fullText === previous.fullText
        );
      });
    const plan = priorPlan && !unchanged ? { ...priorPlan, confirmedConditions: [] } : priorPlan;
    const label = tool.startsWith("custom:")
      ? body.data.custom?.name
      : toolLabels[tool as keyof typeof toolLabels];
    const quota = await claimPlanUsage(ownerId, [{ meter: "chat" }]);
    if (!quota.ok) {
      await finish(null, null, body.data.files ?? null);
      return NextResponse.json({ error: quota.body.error }, { status: quota.status });
    }
    refund = quota.claim.release;
    const reply = await runAssignmentChat(
      ownerId,
      {
        mode,
        answerFormat: body.data.answerFormat,
        messages: toolPromptHistory(first, turns, turnId, prompt, mode),
        plan,
        files,
        custom: tool.startsWith("custom:") ? body.data.custom : undefined,
        additionalRequest: mode === "finish" ? prompt : undefined,
      },
      { toolLabel: label, job },
    );
    const saved = await finish(reply, reply.plan, files);
    if (saved.error || !saved.data) throw new Error("reply save");
    refund = null;
    return NextResponse.json({
      thread: { ...toolThread(thread), updatedAt: new Date().toISOString() },
      reply,
    });
  } catch (error) {
    await refund?.();
    if (started.data === "started") await finish(null, null, body.data.files ?? null);
    if (error instanceof ProviderBillingError)
      return NextResponse.json({ error: error.message }, { status: 502 });
    console.warn(
      "[tool-conversation] answer failed",
      error instanceof Error ? error.name : typeof error,
    );
    return NextResponse.json(
      { error: "답변을 완료하지 못했어요. 저장된 질문에서 다시 시도할 수 있어요." },
      { status: 502 },
    );
  }
}
