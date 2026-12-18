import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("server-only", () => ({}));

import { QuizGenerationSchema } from "@/lib/quiz-generation-schema";
import { ResolveOutput } from "@/lib/services/exam-paper";
import { PaperDraftSchema } from "./draft";

/**
 * Anthropic structured output refuses a schema with more than 16 union-typed parameters
 * ("type": [..] arrays or anyOf/oneOf, which every .nullable() becomes). The first live run
 * of the exam paper failed on every call for this reason, so the count is pinned here.
 */
const ANTHROPIC_UNION_LIMIT = 16;

function countUnionParameters(node: unknown): number {
  if (!node || typeof node !== "object") return 0;
  if (Array.isArray(node)) return node.reduce((n, child) => n + countUnionParameters(child), 0);
  const record = node as Record<string, unknown>;
  const own = Array.isArray(record.type) || "anyOf" in record || "oneOf" in record ? 1 : 0;
  return own + Object.values(record).reduce<number>((n, v) => n + countUnionParameters(v), 0);
}

const unions = (schema: z.ZodType) => countUnionParameters(z.toJSONSchema(schema));

describe("provider response schemas", () => {
  it("keeps the exam paper draft well under the union limit", () => {
    // Only the five optional objects (figure, code, table, compute, recurrence) are nullable.
    expect(unions(PaperDraftSchema)).toBe(5);
  });

  it("keeps the other quiz schemas under the union limit", () => {
    for (const schema of [QuizGenerationSchema, ResolveOutput])
      expect(unions(schema)).toBeLessThanOrEqual(ANTHROPIC_UNION_LIMIT);
  });

  it("counts a nullable field as a union", () => {
    expect(unions(z.object({ a: z.string().nullable(), b: z.string() }))).toBe(1);
  });
});
