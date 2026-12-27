import { z } from "zod";
import { FEEDBACK_STATUSES, TARGET_TYPES } from "./feedback-categories";

export * from "./feedback-categories";

export const FeedbackInsertBody = z.object({
  targetType: z.enum(TARGET_TYPES),
  targetId: z.string().uuid(),
  generationId: z.string().uuid().optional(),
  rating: z.number().int().min(1).max(5),
  category: z.string().min(1).max(50),
  body: z.string().max(500).optional(),
  quizQuestionIndex: z.number().int().min(0).optional(),
});
export type FeedbackInsertBodyT = z.infer<typeof FeedbackInsertBody>;

export const FeedbackPatchBody = z.object({
  status: z.enum(FEEDBACK_STATUSES),
  adminNote: z.string().max(500).optional(),
});
export type FeedbackPatchBodyT = z.infer<typeof FeedbackPatchBody>;
