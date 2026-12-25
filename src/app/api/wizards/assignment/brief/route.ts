import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { AI_RESERVE_USD } from "@/lib/ai-budget";
import { ASSIGNMENT_BRIEF_MAX_CHARS, AssignmentSource } from "@/lib/assignment-workspace";
import { getOwnerId, UnauthorizedError } from "@/lib/auth";
import { ProviderBillingError } from "@/lib/llm-efficiency";
import { claimPlanUsage } from "@/lib/plan-quota";
import { guardRateLimit } from "@/lib/ratelimit";
import { readAssignmentBrief } from "@/lib/services/assignment-brief";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 120;

const Request = z.object({ documents: z.array(AssignmentSource).min(1).max(9) });

export async function POST(request: Request) {
  let ownerId: string;
  try {
    ownerId = await getOwnerId();
  } catch (error) {
    if (error instanceof UnauthorizedError)
      return NextResponse.json({ error: "로그인이 필요해요." }, { status: 401 });
    throw error;
  }
  if (Number(request.headers.get("content-length")) > 240_000)
    return NextResponse.json(
      { error: "과제 안내를 42,000자 이내로 줄여 주세요." },
      { status: 413 },
    );

  const body = Request.safeParse(await request.json().catch(() => undefined));
  if (
    !body.success ||
    body.data.documents.reduce((total, source) => total + source.fullText.length, 0) >
      ASSIGNMENT_BRIEF_MAX_CHARS
  )
    return NextResponse.json(
      { error: "과제 안내를 42,000자 이내로 넣어 주세요." },
      { status: 400 },
    );
  const blocked = await guardRateLimit("ai", ownerId, { aiReserveUsd: AI_RESERVE_USD.wizard });
  if (blocked) return blocked;
  const quota = await claimPlanUsage(ownerId, [{ meter: "helper" }]);
  if (!quota.ok) return NextResponse.json({ error: quota.body.error }, { status: quota.status });
  let read = false;
  try {
    const { brief, modelId } = await readAssignmentBrief(ownerId, body.data.documents);
    read = true;
    const thread = randomUUID();
    const turn = randomUUID();
    const db = getAdminSupabase();
    const opened = await db.rpc("start_tool_conversation_turn", {
      p_owner: ownerId,
      p_tool: "assignment",
      p_thread: thread,
      p_turn: turn,
      p_mode: "chat",
      p_prompt: `${brief.title} 과제 안내 분석`,
    });
    let conversationId: string | null = null;
    if (opened.data === "started") {
      const conditions = brief.requirements
        .map((requirement) => `• ${requirement.label}`)
        .join("\n");
      const sections = [
        { label: "과제에서 할 일", text: brief.task.padEnd(5, " "), references: [] },
        {
          label: "확인한 제출 조건",
          text: conditions || "명시된 제출 조건을 찾지 못했어요.",
          references: brief.requirements
            .filter(({ quote }) => quote.trim().length >= 10)
            .slice(0, 4)
            .map(({ sourceId, quote, title, page }) => ({ sourceId, quote, title, page })),
        },
        ...(brief.uncertainties.length
          ? [
              {
                label: "더 확인할 점",
                text: brief.uncertainties.join("\n").slice(0, 1800),
                references: [],
              },
            ]
          : []),
      ];
      for (const section of sections)
        section.text =
          section.text.length >= 5 ? section.text.slice(0, 1800) : `${section.text} 확인하기`;
      const saved = await db.rpc("finish_tool_conversation_turn", {
        p_owner: ownerId,
        p_thread: thread,
        p_turn: turn,
        p_plan: null,
        p_reply: {
          heading: brief.title.slice(0, 100),
          modelId,
          sections,
          question: brief.question.slice(0, 220),
          plan: null,
        },
        p_files: body.data.documents.slice(0, 8).map((source) => ({ ...source, role: "brief" })),
      });
      if (saved.data) conversationId = thread;
      else if (saved.error)
        console.warn("[assignment-brief] history save failed", saved.error.code);
    } else if (opened.error)
      console.warn("[assignment-brief] history create failed", opened.error.code);
    return NextResponse.json({ brief, conversationId });
  } catch (error) {
    if (!read) await quota.claim.release();
    if (error instanceof ProviderBillingError)
      return NextResponse.json({ error: error.message }, { status: 502 });
    return NextResponse.json(
      {
        error: "과제 안내를 정리하지 못했어요. 다시 시도하거나 제출 조건을 직접 입력할 수 있어요.",
      },
      { status: 502 },
    );
  }
}
