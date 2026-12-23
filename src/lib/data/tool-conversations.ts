import "server-only";
import { AssignmentChatReply, AssignmentChatRequest, ChatPlan } from "@/lib/assignment-chat";
import { getJob, type JobView } from "@/lib/data/jobs";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/types";
import type { ConversationTool, ToolJob, ToolThread, ToolTurn } from "@/lib/tool-conversations";

type ThreadRow = Database["public"]["Tables"]["tool_conversations"]["Row"];
type TurnRow = Database["public"]["Tables"]["tool_conversation_turns"]["Row"];

export const toolPageSize = 30;
export const turnPageSize = 40;

export function toolThread(row: Pick<ThreadRow, "id" | "title" | "updated_at">): ToolThread {
  return { id: row.id, title: row.title, updatedAt: row.updated_at };
}

function toolTurn(row: TurnRow): ToolTurn {
  return {
    id: row.id,
    mode: row.mode,
    prompt: row.prompt,
    state:
      row.state === "answering" && Date.now() - Date.parse(row.updated_at) > 180_000
        ? "error"
        : row.state,
    reply: AssignmentChatReply.safeParse(row.reply).data ?? null,
  };
}

export async function listToolThreads(ownerId: string, tool: ConversationTool, offset: number) {
  const { data, error } = await getAdminSupabase()
    .from("tool_conversations")
    .select("id,title,updated_at")
    .eq("owner_id", ownerId)
    .eq("tool", tool)
    .order("updated_at", { ascending: false })
    .order("id", { ascending: false })
    .range(offset, offset + toolPageSize);
  if (error) throw error;
  return { items: data.slice(0, toolPageSize).map(toolThread), more: data.length > toolPageSize };
}

export async function loadToolThread(ownerId: string, tool: ConversationTool, id: string) {
  const { data, error } = await getAdminSupabase()
    .from("tool_conversations")
    .select("*")
    .eq("owner_id", ownerId)
    .eq("tool", tool)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * What a polling client needs to know while a reply or job runs, without the turns' replies or
 * the thread's attached file texts: the job, and a signature that changes whenever a turn does.
 */
export async function loadToolThreadStatus(ownerId: string, tool: ConversationTool, id: string) {
  const admin = getAdminSupabase();
  const { data: thread, error } = await admin
    .from("tool_conversations")
    .select("id,job_id,updated_at")
    .eq("owner_id", ownerId)
    .eq("tool", tool)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!thread) return null;
  const { data: turns, error: turnError } = await admin
    .from("tool_conversation_turns")
    .select("id,state,updated_at")
    .eq("owner_id", ownerId)
    .eq("thread_id", thread.id)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(turnPageSize);
  if (turnError) throw turnError;
  const answering = turns.some(
    (turn) => turn.state === "answering" && Date.now() - Date.parse(turn.updated_at) <= 180_000,
  );
  return {
    job: await loadToolJob(ownerId, thread.job_id),
    answering,
    signature: [
      thread.updated_at,
      ...turns.map((turn) => `${turn.id}:${turn.state}:${turn.updated_at}`),
    ].join("|"),
  };
}

export async function listToolTurns(ownerId: string, threadId: string, before?: string) {
  const query = getAdminSupabase()
    .from("tool_conversation_turns")
    .select("*")
    .eq("owner_id", ownerId)
    .eq("thread_id", threadId);
  const { data, error } = await (before ? query.lt("created_at", before) : query)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(turnPageSize + 1);
  if (error) throw error;
  return {
    turns: data.slice(0, turnPageSize).reverse().map(toolTurn),
    before: data.length > turnPageSize ? data[turnPageSize - 1].created_at : null,
  };
}

export async function firstToolTurn(ownerId: string, threadId: string) {
  const { data, error } = await getAdminSupabase()
    .from("tool_conversation_turns")
    .select("*")
    .eq("owner_id", ownerId)
    .eq("thread_id", threadId)
    .eq("mode", "chat")
    .order("created_at")
    .order("id")
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data ? toolTurn(data) : null;
}

export function storedToolFiles(row: ThreadRow) {
  return (AssignmentChatRequest.shape.files.safeParse(row.files).data ?? []).map(
    ({ role, ...source }) => ({ role, source, pageCount: null, needsReview: false }),
  );
}

export function storedToolPlan(row: ThreadRow) {
  return ChatPlan.safeParse(row.plan).data ?? null;
}

export async function loadToolJob(ownerId: string, jobId: string | null): Promise<ToolJob | null> {
  if (!jobId) return null;
  const job = await getJob({ ownerId, jobId });
  return job ? toolJob(job) : null;
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function keyText(value: unknown) {
  return typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
}

const jobRequestLabels = {
  topic: "주제",
  assignmentTitle: "과제",
  subject: "과목",
  bookTitle: "책",
  bookAuthor: "저자",
  reportType: "글의 유형",
  targetPages: "목표 쪽수",
  durationMin: "발표 시간(분)",
  remainingMin: "남은 시간(분)",
  audience: "읽는 대상",
  goal: "목표",
  dueAt: "마감",
  constraints: "과제 조건",
  noticeText: "공지 원문",
  notes: "내 메모",
  additionalRequest: "추가 요청",
  weakSpots: "어려운 부분",
  feeling: "읽고 느낀 점",
};

/** Body-draft wizards whose result card carries the "내 표현으로 다시 쓰기" editor. */
const REWRITABLE_JOB_TOOLS = new Set(["presentation", "report-structure", "book-review"]);
/** Request fields those result cards read; nothing else from the request is sent back. */
const RESULT_CARD_INPUTS = [
  "topic",
  "durationMin",
  "audience",
  "goal",
  "outputMode",
  "reportType",
  "targetPages",
];

export function toolJob(job: JobView): ToolJob {
  const input = Object.entries(jobRequestLabels).flatMap(([key, label]) => {
    const raw = job.inputParams[key];
    const value = Array.isArray(raw) ? raw.map(keyText).filter(Boolean).join("\n") : keyText(raw);
    return value ? [`${label}\n${value}`] : [];
  });
  const output = object(job.result?.output);
  const sections = new Set<string>();
  const evidence = new Set<string>();
  for (const key of ["headline", "title", "thesis"]) {
    const text = keyText(output[key]);
    if (text) sections.add(text);
  }
  for (const key of [
    "sections",
    "outline",
    "requirements",
    "topics",
    "schedule",
    "paragraphs",
    "qaBank",
  ]) {
    const items = output[key];
    if (!Array.isArray(items)) continue;
    for (const item of items) {
      const row = object(item);
      const label = [row.title, row.label, row.topic, row.name, row.question, row.task]
        .map(keyText)
        .find(Boolean);
      const detail = [
        ...new Set(
          [
            row.draft,
            row.text,
            row.speakerNote,
            row.purpose,
            row.requirement,
            row.action,
            row.reason,
            row.answer,
            row.quote,
            row.checkMethod,
            row.expectedAnswer,
          ]
            .map(keyText)
            .filter(Boolean),
        ),
      ];
      const points = Array.isArray(row.points) ? row.points.map(keyText).filter(Boolean) : [];
      const content = [label, ...detail, ...points.map((point) => `• ${point}`)]
        .filter(Boolean)
        .join("\n");
      if (content) sections.add(content);
      // Book review paragraphs carry their quotes as `citations`.
      for (const citation of Array.isArray(row.citations) ? row.citations : []) {
        const ref = object(citation);
        const quote = keyText(ref.quote);
        if (quote) evidence.add(`[출처: ${keyText(ref.sourceLabel) || "출처 미상"}] "${quote}"`);
      }
      for (const citation of Array.isArray(row.references) ? row.references : []) {
        const ref = object(citation);
        const quote = keyText(ref.quote);
        if (quote)
          evidence.add(
            [keyText(ref.title), typeof ref.page === "number" ? `${ref.page}쪽` : "", quote]
              .filter(Boolean)
              .join(" · "),
          );
      }
    }
  }
  const rewritable =
    job.status === "done" && REWRITABLE_JOB_TOOLS.has(job.tool) && job.result?.output;
  return {
    id: job.id,
    tool: job.tool,
    generationId: job.generationId,
    payload: rewritable
      ? {
          ...Object.fromEntries(
            RESULT_CARD_INPUTS.flatMap((key) => {
              const value = job.inputParams[key];
              return typeof value === "string" || typeof value === "number" ? [[key, value]] : [];
            }),
          ),
          output: job.result?.output,
        }
      : null,
    status: job.status,
    request: input.join("\n\n"),
    result: Array.from(sections).join("\n\n").slice(0, 30000),
    evidence: Array.from(evidence).slice(0, 30),
  };
}
