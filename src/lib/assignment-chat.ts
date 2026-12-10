import { z } from "zod";
import { REPORT_TYPES } from "./assignment-types";
import {
  ASSIGNMENT_REQUEST_MAX_CHARS,
  AssignmentSource,
  PRESENTATION_MINUTES,
} from "./assignment-workspace";
import { WIZARD_DRAFT_NOTICE } from "./wizard-limits";

export const CHAT_STARTERS = [
  {
    label: "과제 방향 잡기",
    text: "과제 안내를 바탕으로 요구사항을 나누고, 첫 단계부터 같이 정리하고 싶어요.",
  },
  {
    label: "읽기 자료 이해",
    text: "읽기 자료에서 핵심 주장과 제가 과제에 활용할 근거를 찾고 싶어요.",
  },
  {
    label: "초안 피드백",
    text: "제가 쓴 초안을 과제 기준으로 검토하고, 가장 먼저 고칠 부분을 알려주세요.",
  },
  { label: "발표 준비", text: "청중이 이해할 수 있게 발표 흐름과 예상 질문을 잡고 싶어요." },
] as const;

export const ANSWER_FORMATS = {
  auto: "자동",
  steps: "단계별 안내",
  checklist: "체크리스트",
  table: "비교표",
} as const;

export const ChatAnswerFormat = z.enum(["steps", "checklist", "table"]);
export const ChatFormatChoice = z.enum(["auto", ...ChatAnswerFormat.options]);
export type ChatFormatChoiceT = z.infer<typeof ChatFormatChoice>;

export const ChatPlan = z.object({
  topic: z.string().trim().max(180),
  kind: z.enum(["discussion", "report", "slides", "both"]),
  reportType: z.enum(REPORT_TYPES),
  targetPages: z.number().min(1).max(20).nullable(),
  durationMin: PRESENTATION_MINUTES.nullable(),
  guideOnly: z.boolean(),
  confirmedConditions: z.array(z.string().trim().min(6).max(260)).max(16),
  studentNotes: z.array(z.string().trim().min(6).max(600)).max(4),
});

const ChatCitation = z.object({
  sourceId: z.string().min(1).max(40),
  quote: z.string().min(10).max(360),
  title: z.string().optional(),
  page: z.number().int().positive().nullable().optional(),
});

const ChatSection = z.object({
  label: z.string().trim().max(90),
  text: z.string().trim().min(5).max(1800),
  references: z.array(ChatCitation).max(4),
  extraCells: z.array(z.string().trim().max(240)).max(2).optional(),
});
const TableHeaders = z.array(z.string().trim().min(1).max(28)).min(2).max(4);

export const AssignmentChatReply = z.object({
  heading: z.string().trim().min(2).max(100),
  sections: z.array(ChatSection).min(1).max(5),
  question: z.string().trim().max(220),
  plan: ChatPlan.nullable(),
  format: ChatAnswerFormat.nullable().optional(),
  requestedFormat: ChatFormatChoice.optional(),
  modelId: z.string().max(180).optional(),
  tableHeaders: TableHeaders.nullable().optional(),
});

export const AssignmentChatModelReply = AssignmentChatReply.omit({
  requestedFormat: true,
  modelId: true,
}).extend({
  format: ChatAnswerFormat.nullable(),
  tableHeaders: TableHeaders.nullable(),
  sections: z
    .array(ChatSection.required({ extraCells: true }))
    .min(1)
    .max(5),
});

export const CustomAssignmentTool = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(2).max(60),
  starter: z.string().trim().max(500),
  instructions: z.string().trim().min(8).max(1200),
});
export type CustomAssignmentToolT = z.infer<typeof CustomAssignmentTool>;

export const AssignmentChatRequest = z.object({
  mode: z.enum(["chat", "finish"]),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(3800),
      }),
    )
    .min(1)
    .max(12)
    .refine((messages) => messages[0].role === "user"),
  files: z
    .array(
      AssignmentSource.extend({
        role: z.enum(["brief", "reading"]).default("reading"),
      }),
    )
    .max(8)
    .refine((files) => new Set(files.map((file) => file.id)).size === files.length),
  plan: ChatPlan.nullable(),
  answerFormat: ChatFormatChoice.optional(),
  custom: CustomAssignmentTool.pick({ name: true, instructions: true }).optional(),
  additionalRequest: z.string().trim().max(ASSIGNMENT_REQUEST_MAX_CHARS).optional(),
});
export type AssignmentChatRequestT = z.infer<typeof AssignmentChatRequest>;
export type AssignmentChatReplyT = z.infer<typeof AssignmentChatReply>;
export type ChatPlanT = z.infer<typeof ChatPlan>;

export function getChatTable(reply: AssignmentChatReplyT) {
  const headers = reply.tableHeaders ?? ["항목", "정리"];
  return {
    headers,
    rows: reply.sections.map((section, index) => [
      section.label || `항목 ${index + 1}`,
      section.text,
      ...headers.slice(2).map((_, cellIndex) => section.extraCells?.[cellIndex] || "확인 필요"),
    ]),
  };
}

/**
 * Chat answers are coaching, but a long run of plain prose can be pasted as an assignment
 * body. Such answers get the same warnings and rewrite editor as a "마무리 정리" draft.
 */
export function looksLikeDraftReply(reply: AssignmentChatReplyT) {
  // The display format (steps, checklist, table) says nothing about whether it is a body.
  const prose = reply.sections.reduce(
    (total, section) =>
      total +
      section.text.length +
      (reply.format === "table"
        ? (section.extraCells ?? []).reduce((sum, cell) => sum + cell.length, 0)
        : 0),
    0,
  );
  return prose >= DRAFT_LIKE_PROSE_CHARS;
}
export const DRAFT_LIKE_PROSE_CHARS = 900;

/** A chat reply as plain text, without the AI-draft warnings: the seed for a rewrite. */
export function chatReplyBodyText(reply: AssignmentChatReplyT) {
  const citations = new Set(
    reply.sections.flatMap(({ references }) =>
      references.map(({ title, page, quote }) =>
        [title ?? "첨부 자료", page ? `${page}쪽` : "", quote].filter(Boolean).join(" · "),
      ),
    ),
  );
  let body: string;
  if (reply.format === "table") {
    const { headers, rows } = getChatTable(reply);
    const row = (cells: string[]) =>
      `| ${cells.map((cell) => cell.replaceAll("|", "\\|").replace(/\s*\n\s*/g, " ")).join(" | ")} |`;
    body = [row(headers), row(headers.map(() => "---")), ...rows.map(row)].join("\n");
  } else {
    body = reply.sections
      .map(({ label, text }, index) => {
        const parts = [label, text].filter(Boolean);
        if (reply.format === "checklist") return `- [ ] ${parts.join(" · ").replaceAll("\n", " ")}`;
        if (reply.format === "steps")
          return `${index + 1}. ${parts.join(" · ").replaceAll("\n", " ")}`;
        return parts.join("\n");
      })
      .join(reply.format ? "\n" : "\n\n");
  }
  return [
    reply.heading,
    body,
    reply.question,
    citations.size ? `자료 근거\n${[...citations].join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** A chat reply as copied: the fixed AI-draft warning at both ends (CLAUDE.md §4). */
export function formatChatReplyText(reply: AssignmentChatReplyT) {
  return `${WIZARD_DRAFT_NOTICE}\n\n${chatReplyBodyText(reply)}\n\n${WIZARD_DRAFT_NOTICE}`;
}
