import { z } from "zod";

export const CORE_SUMMARY_VERSION = 1;

export const CoreSummary = z.object({
  overview: z.string().trim().min(12).max(240),
  sections: z
    .array(
      z.object({
        title: z.string().trim().min(2).max(65),
        points: z.array(z.string().trim().min(5).max(155)).min(1).max(5),
        details: z.array(z.string().trim().min(3).max(160)).max(3),
        pages: z.array(z.number().int().positive()).max(3),
      }),
    )
    .min(1)
    .max(10),
  review: z.array(z.string().trim().min(5).max(120)).max(4),
});

export type CoreSummaryT = z.infer<typeof CoreSummary>;

export function readCoreSummary(payload: unknown): CoreSummaryT | null {
  if (!payload || typeof payload !== "object" || !("coreSummary" in payload)) return null;
  const entry = payload.coreSummary;
  if (
    !entry ||
    typeof entry !== "object" ||
    !("version" in entry) ||
    entry.version !== CORE_SUMMARY_VERSION ||
    !("content" in entry)
  )
    return null;
  const parsed = CoreSummary.safeParse(entry.content);
  return parsed.success ? parsed.data : null;
}
