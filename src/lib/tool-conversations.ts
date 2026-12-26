import { z } from "zod";
import type { AssignmentChatReplyT, ChatPlanT } from "./assignment-chat";
import type { AssignmentPdfWithRole } from "./assignment-workspace-client";

export const toolLabels = {
  "assignment-chat": "과제 채팅",
  assignment: "과제 도우미",
  presentation: "발표자료 구조화",
  "report-structure": "리포트 구조 설계",
  "report-checklist": "교수 요구사항 확인",
  "exam-cram": "벼락치기 학습 계획",
  "book-review": "독후감 초안",
} as const;

export type StandardTool = keyof typeof toolLabels;
export type ConversationTool = StandardTool | `custom:${string}`;
export const ConversationToolKey = z
  .union([
    z.enum(Object.keys(toolLabels) as StandardTool[]),
    z.string().regex(/^custom:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i),
  ])
  .transform((value) => value as ConversationTool);

export type ToolThread = { id: string; title: string; updatedAt: string };
export type ToolTurn = {
  id: string;
  mode: "chat" | "finish";
  prompt: string;
  state: "answering" | "done" | "error";
  reply: AssignmentChatReplyT | null;
};
export type ToolJob = {
  id: string;
  /** The wizard that ran the job, e.g. "presentation". */
  tool: string;
  /** History record of the result, when the wizard saved one. */
  generationId: string | null;
  /**
   * `{ ...input, output }` of a finished body-draft job, so the conversation can redraw the
   * wizard's own result card with its rewrite editor. Null for other tools.
   */
  payload: Record<string, unknown> | null;
  status: "pending" | "running" | "done" | "error" | "cancelled";
  request: string;
  result: string;
  evidence: string[];
};
export type ToolThreadDetail = {
  thread: ToolThread;
  turns: ToolTurn[];
  files: AssignmentPdfWithRole[];
  plan: ChatPlanT | null;
  job: ToolJob | null;
  before: string | null;
};
