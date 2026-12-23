import { logServerError } from "@/lib/server-log";
import "server-only";
import { z } from "zod";
import { estimateCost, generate } from "@/lib/claude";
import { ProviderBillingError } from "@/lib/llm-efficiency";
import { loadPrompt } from "@/lib/prompts";
import { parseModelJson, SummarizeGenerationSchema, type SummarizeOutputT } from "@/lib/schemas";
import { studentMessage } from "@/lib/student-error";
import { groundSummaryCitations, SummaryCitationError } from "@/lib/summary-grounding";
import {
  SUMMARY_SOURCE_REFERENCE_RULE,
  summarySourceSegments,
} from "@/lib/summary-source-segments";

export const SummaryAuditResponse = z.object({
  faithful: z.boolean(),
  complete: z.boolean(),
  issues: z.array(z.string().max(300)).max(10),
  additions: z
    .array(
      z.object({
        content: z.string().min(20).max(800),
        sourceQuote: z.string(),
      }),
    )
    .max(30),
});
/** Verify the visible content; one bounded recheck can validate grounded additions. */
export async function auditSummary(input: {
  summary: SummarizeOutputT;
  source: string;
  intentNote?: string;
  stopSignal?: AbortSignal;
}) {
  let candidate = input.summary;
  let summary: SummarizeOutputT | null = null;
  let error = "요약의 핵심 내용과 원문을 대조하지 못했어요.";
  let modelId = "unknown";
  const usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 };
  let costUsd = 0;
  let feedback = "";
  let issues: string[] = [];
  const sourceReferences = summarySourceSegments(input.source);
  for (let attempt = 0; attempt < 2; attempt++) {
    input.stopSignal?.throwIfAborted();
    try {
      const result = await generate({
        tool: "summary-verify",
        rulePrompt: `${loadPrompt("summary-verify")}\n${SUMMARY_SOURCE_REFERENCE_RULE}`,
        responseSchema: SummaryAuditResponse,
        dynamicContext: `학생 요청: ${input.intentNote ?? "자료 전체 학습 정리"}${feedback}`,
        userInput: JSON.stringify({
          source: sourceReferences.segments,
          summary: candidate.blocks.map(
            ({ sourceQuote: _quote, sourcePage: _page, ...visible }) => visible,
          ),
        }),
        maxTokens: 8192,
        temperature: 0,
        effort: "low",
        timeoutMs: 35_000,
        abortSignal: input.stopSignal,
      });
      modelId = result.modelId;
      costUsd += estimateCost(result.usage, result.modelId);
      for (const key of Object.keys(usage) as Array<keyof typeof usage>)
        usage[key] += result.usage[key];
      if (result.finishReason === "length" || result.finishReason === "error")
        throw new SyntaxError("요약 검수 응답의 형식이 맞지 않았어요.");
      const audit = parseModelJson(SummaryAuditResponse, result.text);
      issues = audit.issues;
      if (!audit.faithful) throw new Error("요약의 원문 일치를 확인하지 못했어요.");
      if (audit.additions.some(({ sourceQuote }) => !/^source-\d+$/u.test(sourceQuote.trim())))
        throw new SummaryCitationError("보충 내용의 원문 근거를 확인하지 못했어요.");
      const additions = sourceReferences.resolve(
        audit.additions.map((addition) => ({ type: "para" as const, ...addition })),
      );
      candidate = groundSummaryCitations(
        SummarizeGenerationSchema.parse({
          ...candidate,
          blocks: [...candidate.blocks, ...additions],
        }),
        input.source,
      );
      if (audit.complete) {
        summary = candidate;
        break;
      }
      // Recheck the supplemented content rather than discarding a repairable summary.
      // Contradictions and fabricated citations never reach this retry path.
      if (!audit.additions.length || attempt === 1)
        throw new Error("요약의 핵심 내용 범위를 확인하지 못했어요.");
    } catch (e) {
      input.stopSignal?.throwIfAborted();
      if (e instanceof ProviderBillingError) throw e;
      logServerError("[summary-audit] audit attempt failed", e);
      error =
        e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")
          ? "요약 내용 검수 응답 시간이 초과됐어요."
          : studentMessage(e, error);
      if (attempt === 0 && (e instanceof SyntaxError || e instanceof z.ZodError)) {
        feedback =
          "\n직전 검수 응답의 형식이 맞지 않았어요. faithful, complete, issues, additions를 가진 JSON 객체를 반환하세요. additions의 각 항목은 content와 sourceQuote만 가진 객체예요.";
        continue;
      }
      if (attempt === 0 && e instanceof SummaryCitationError) {
        feedback =
          "\n직전 보충 내용의 인용이 실제 원문과 일치하지 않았어요. 처음부터 다시 대조하고 각 sourceQuote에 해당 사실을 뒷받침하는 source 구간 id를 정확히 쓰세요. 다른 구간이나 존재하지 않는 id를 쓰지 마세요.";
        continue;
      }
      break;
    }
  }
  return { summary, error, modelId, usage, costUsd, issues };
}
