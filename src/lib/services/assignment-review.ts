import "server-only";
import { z } from "zod";
import { estimateCost, type GenerateResult, generate } from "@/lib/claude";
import { ProviderBillingError } from "@/lib/llm-efficiency";
import { loadPrompt } from "@/lib/prompts";
import { parseModelJson, type WizardSourceReferenceT } from "@/lib/schemas";

const ReviewOutput = z.object({
  revisions: z
    .array(
      z.object({
        id: z.number().int(),
        draft: z.string().trim().min(20).max(1200),
      }),
    )
    .max(12),
  notes: z.array(z.string().trim().min(5).max(240)).max(4),
});

type ReviewPart = {
  id: number;
  title: string;
  draft?: string;
  references?: WizardSourceReferenceT[];
  points?: string[];
  seconds?: number;
};

export async function reviewAssignment(input: {
  kind: string;
  topic: string;
  rubric?: string;
  studentNotes?: string;
  additionalRequest?: string;
  parts: ReviewPart[];
}) {
  if (!input.studentNotes?.trim() || !input.parts.some((part) => part.references?.length)) return;
  const parts = input.parts
    .filter((part) => part.references?.length)
    .map((part) => ({
      ...part,
      references: part.references?.map(({ sourceId, quote }) => ({ sourceId, quote })),
    }));
  let result: GenerateResult | undefined;
  try {
    result = await generate({
      tool: "report-structure",
      rulePrompt: loadPrompt("assignment-review"),
      dynamicContext: "",
      userInput: JSON.stringify({ ...input, parts }),
      responseSchema: ReviewOutput,
      maxTokens: 4096,
      timeoutMs: 22_000,
    });
    const reviewed = parseModelJson(ReviewOutput, result.text);
    return { reviewed, usage: result.usage, costUsd: estimateCost(result.usage, result.modelId) };
  } catch (error) {
    return {
      billingError: error instanceof ProviderBillingError ? error.message : undefined,
      reviewed: undefined,
      usage: result?.usage,
      costUsd: result ? estimateCost(result.usage, result.modelId) : 0,
    };
  }
}

export function applyAssignmentReview(
  review: Awaited<ReturnType<typeof reviewAssignment>>,
  parts: ReviewPart[],
  validate: (part: ReviewPart) => void,
  generation: GenerateResult,
) {
  if (review?.usage) {
    for (const key of Object.keys(review.usage) as (keyof GenerateResult["usage"])[]) {
      generation.usage[key] += review.usage[key];
    }
  }
  for (const revised of review?.reviewed?.revisions ?? []) {
    const part = parts.find((item) => item.id === revised.id);
    if (!part) continue;
    const candidate = { ...part, draft: revised.draft };
    validate(candidate);
    if (candidate.draft) part.draft = candidate.draft;
  }
}
