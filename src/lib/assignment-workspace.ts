import { z } from "zod";
import { REPORT_TYPES } from "./assignment-types";

export const ASSIGNMENT_PDF_MAX_BYTES = 4_000_000;
export const ASSIGNMENT_SOURCE_MAX_CHARS = 56_000;
export const ASSIGNMENT_BRIEF_MAX_CHARS = 42_000;
export const ASSIGNMENT_RUBRIC_MAX_CHARS = 9_000;
export const ASSIGNMENT_REQUEST_MAX_CHARS = 1200;
export const PRESENTATION_MINUTES = z.number().int().min(3).max(40);
export const PRESENTATION_SLIDE_COUNT = z.number().int().min(4).max(12);
export const DraftOutputMode = z.enum(["outline", "draft"]);
export type DraftOutputModeT = z.infer<typeof DraftOutputMode>;

export const AssignmentSource = z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1).max(180),
  fullText: z.string().trim().min(1).max(ASSIGNMENT_SOURCE_MAX_CHARS),
  originalPdf: z.literal(true).optional(),
});
export type AssignmentSourceT = z.infer<typeof AssignmentSource>;

export const AssignmentBrief = z.object({
  title: z.string().trim().min(2).max(160),
  task: z.string().trim().min(2).max(400),
  deliverables: z.array(z.enum(["report", "slides"])).max(2),
  reportType: z.enum(REPORT_TYPES),
  targetPages: z.number().min(1).max(20).nullable(),
  durationMin: PRESENTATION_MINUTES.nullable(),
  requirements: z
    .array(
      z.object({
        category: z.enum([
          "내용",
          "읽기 범위",
          "분량·시간",
          "파일·제출",
          "마감",
          "평가",
          "AI 사용",
        ]),
        label: z.string().trim().min(2).max(220),
        quote: z.string().trim().min(6).max(360),
        sourceId: z.string().min(1).max(40),
        page: z.number().int().positive().nullable().optional(),
        title: z.string().optional(),
      }),
    )
    .max(22),
  uncertainties: z.array(z.string().trim().min(2).max(240)).max(8),
  question: z.string().trim().min(5).max(280),
});
export type AssignmentBriefT = z.infer<typeof AssignmentBrief>;

export const WorkspaceSources = z
  .array(AssignmentSource)
  .max(8)
  .refine((sources) => new Set(sources.map((source) => source.id)).size === sources.length);

export const WorkspaceDraftFields = {
  assignmentRubric: z.string().trim().max(ASSIGNMENT_RUBRIC_MAX_CHARS).optional(),
  additionalRequest: z.string().trim().max(ASSIGNMENT_REQUEST_MAX_CHARS).optional(),
  workspaceSources: WorkspaceSources.optional(),
  outputMode: DraftOutputMode.optional(),
};
