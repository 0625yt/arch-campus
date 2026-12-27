import "server-only";
import { z } from "zod";
import type { OwnAiChatDone } from "@/lib/own-ai-protocol";
import { loadPrompt } from "@/lib/prompts";
import { logServerError } from "@/lib/server-log";
import {
  buildDynamicContext,
  buildMaterialBlock,
  fetchMaterialMeta,
  fetchRecentMessages,
  fetchThreadWithOwnerGuard,
  MAX_HISTORY_TURNS,
  MAX_USER_MESSAGE_LEN,
  parseChatResponse,
} from "@/lib/services/chat";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";
import { composePrompt, fail, OwnAiBase, type OwnAiOutcome, ownAiModelId } from "./shared";

const MAX_ANSWER_CHARS = 20_000;
const ANSWER_RUN = "answer";

export const OwnAiChatBody = OwnAiBase.extend({
  threadId: z.uuid(),
  /** Id of the student's message row, so a lost response can be retried without saving twice. */
  runId: z.uuid(),
  message: z.string().trim().min(1).max(MAX_USER_MESSAGE_LEN),
});

export async function stepOwnAiChat(
  ownerId: string,
  body: z.infer<typeof OwnAiChatBody>,
): Promise<OwnAiOutcome<OwnAiChatDone>> {
  const thread = await fetchThreadWithOwnerGuard(ownerId, body.threadId);
  if (!thread) return fail(404, "대화를 찾을 수 없어요.");

  const raw = body.outputs[ANSWER_RUN];
  if (raw === undefined) {
    const meta = await fetchMaterialMeta(ownerId, thread.material_id);
    if (!meta) return fail(404, "자료를 찾을 수 없어요.");
    const history = await fetchRecentMessages(thread.id, MAX_HISTORY_TURNS);
    return {
      status: "pending",
      done: 0,
      total: 1,
      runs: [
        {
          id: ANSWER_RUN,
          tier: "light",
          json: false,
          prompt: composePrompt({
            rules: loadPrompt("chat"),
            context: `${buildDynamicContext(thread, meta, body.message)}\n\n마지막 학생 메시지(question)에 규칙대로 답하세요. 답변만 출력하세요.`,
            data: `${buildMaterialBlock(thread, meta)}\n\n${JSON.stringify({ history, question: body.message })}`,
          }),
        },
      ],
    };
  }

  const parsed = parseChatResponse(raw);
  const answer = parsed.body.slice(0, MAX_ANSWER_CHARS).trim();
  if (!answer) return fail(422, "내 AI가 답을 비워서 보냈어요. 다시 물어봐 주세요.", true);
  const result = {
    ok: true as const,
    done: true as const,
    body: answer,
    citations: parsed.citations,
  };
  const db = getAdminSupabase();
  const now = Date.now();
  // One statement keeps the pair together; the later timestamp keeps their order.
  const { error } = await db.from("chat_messages").insert([
    {
      id: body.runId,
      thread_id: thread.id,
      owner_id: ownerId,
      role: "user",
      content: body.message,
      created_at: new Date(now).toISOString(),
    },
    {
      id: crypto.randomUUID(),
      thread_id: thread.id,
      owner_id: ownerId,
      role: "assistant",
      content: answer,
      citations: parsed.citations as unknown as Json,
      model_id: ownAiModelId(body.provider),
      created_at: new Date(now + 1).toISOString(),
    },
  ]);
  if (error) {
    if (error.code === "23505") {
      const existing = await db
        .from("chat_messages")
        .select("id")
        .eq("id", body.runId)
        .eq("thread_id", thread.id)
        .eq("owner_id", ownerId)
        .maybeSingle();
      if (existing.data) return { status: "done", result };
    }
    logServerError("[own-ai.chat] insert failed", error);
    return fail(503, "답을 저장하지 못했어요. 다시 시도해 주세요.");
  }
  return { status: "done", result };
}
