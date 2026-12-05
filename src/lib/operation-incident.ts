import { z } from "zod";

const notes = z.string().trim().max(1000).optional();
const jobContext = z.object({ source: z.literal("job"), jobId: z.uuid() });
const uploadContext = z.object({
  source: z.literal("upload"),
  filename: z.string().trim().min(1).max(300).optional(),
  error: z.string().trim().min(1).max(1600),
});

export type OperationReportContext = z.infer<typeof jobContext> | z.infer<typeof uploadContext>;

export const operationReportSchema = z.discriminatedUnion("source", [
  jobContext.extend({ requestId: z.uuid(), notes }),
  uploadContext.extend({ requestId: z.uuid(), notes }),
]);

export const incidentStatuses = ["new", "reviewing", "resolved"] as const;

export const incidentStatusLabels: Record<(typeof incidentStatuses)[number], string> = {
  new: "미확인",
  reviewing: "확인 중",
  resolved: "해결",
};
