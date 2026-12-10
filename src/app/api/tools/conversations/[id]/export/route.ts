import { z } from "zod";
import { AssignmentChatReply, formatChatReplyText } from "@/lib/assignment-chat";
import { tryGetOwnerId } from "@/lib/auth";
import { getJob } from "@/lib/data/jobs";
import { loadToolThread, toolJob } from "@/lib/data/tool-conversations";
import { kstDateKey, kstTimeLabel } from "@/lib/kst";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { ConversationToolKey, toolLabels } from "@/lib/tool-conversations";
import { MARKED_DRAFT_NOTICE, WIZARD_DRAFT_NOTICE } from "@/lib/wizard-limits";

const cache = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };
const timestamp = (date: string) => `${kstDateKey(date)} ${kstTimeLabel(date)} (한국 시간)`;

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) return new Response(null, { status: 401, headers: cache });
  const id = z.uuid().safeParse((await params).id);
  const tool = ConversationToolKey.safeParse(new URL(request.url).searchParams.get("tool"));
  if (!id.success || !tool.success) return new Response(null, { status: 404, headers: cache });
  const thread = await loadToolThread(ownerId, tool.data, id.data);
  if (!thread) return new Response(null, { status: 404, headers: cache });

  const label = toolLabels[tool.data as keyof typeof toolLabels] ?? "내 맞춤 도구";
  const sections = [
    "AI 사용 기록",
    thread.title,
    `도구 · ${label}`,
    `작업 시작 · ${timestamp(thread.created_at)}`,
  ];
  const db = getAdminSupabase();
  if (thread.job_id) {
    const job = await getJob({ ownerId, jobId: thread.job_id });
    if (job) {
      const detail = toolJob(job);
      sections.push(
        `활용 목적 · ${label}`,
        `기록된 생성 모델 · ${job.modelId ?? "저장된 정보 없음"}`,
        `생성 시각 · ${timestamp(job.finishedAt ?? job.createdAt)}`,
        `입력과 과제 조건\n${detail.request}`,
        // detail.result is already capped, so the closing warning always survives.
        `생성 결과\n${WIZARD_DRAFT_NOTICE}\n\n${detail.result}\n\n${WIZARD_DRAFT_NOTICE}`,
        ...detail.evidence,
      );
    }
  }
  const batch = 100;
  const until = new Date().toISOString();
  for (let offset = 0; ; offset += batch) {
    const { data, error } = await db
      .from("tool_conversation_turns")
      .select("prompt,reply,state,created_at")
      .eq("owner_id", ownerId)
      .eq("thread_id", thread.id)
      .lte("created_at", until)
      .order("created_at")
      .order("id")
      .range(offset, offset + batch - 1);
    if (error) return new Response(null, { status: 503, headers: cache });
    for (const turn of data) {
      sections.push(`학생 요청 · ${timestamp(turn.created_at)}\n${turn.prompt}`);
      const reply = AssignmentChatReply.safeParse(turn.reply);
      if (reply.success) {
        sections.push(
          "AI 결과 · " +
            (reply.data.modelId ?? "저장된 모델 정보 없음") +
            "\n" +
            formatChatReplyText(reply.data),
        );
      } else {
        sections.push(turn.state === "error" ? "응답 작성 실패" : "저장된 응답 없음");
      }
    }
    if (data.length < batch) break;
  }
  sections.push("내가 확인한 근거와 수정한 내용\n");
  // Plain text so students can fill in the last section; the warning keeps the bold markers
  // of the CLAUDE.md §4 wording, the only emphasis plain text can carry.
  const text = sections.join("\n\n").replaceAll(WIZARD_DRAFT_NOTICE, MARKED_DRAFT_NOTICE);
  return new Response(`\uFEFF${text}`, {
    headers: {
      ...cache,
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": 'attachment; filename="assignment-ai-usage.txt"',
      "X-Content-Type-Options": "nosniff",
    },
  });
}
