import { NextResponse } from "next/server";
import { AI_RESERVE_USD } from "@/lib/ai-budget";
import {
  MAX_SUBMISSION_CHARS,
  reconcileSubmissionFindings,
  SubmissionCriteria,
  SubmissionFindings,
  SubmissionSections,
} from "@/lib/assignment-submission";
import { tryGetOwnerId } from "@/lib/auth";
import { estimateCost, generate, getModelVendor } from "@/lib/claude";
import { logGenerationUsage } from "@/lib/data/generation-log";
import { ProviderBillingError } from "@/lib/llm-efficiency";
import { parseDocument } from "@/lib/parsers";
import { assertDocumentContent } from "@/lib/parsers/content";
import { guardDraftHelper, withPlanUsage } from "@/lib/plan-quota";
import { loadPrompt } from "@/lib/prompts";
import { guardRateLimit } from "@/lib/ratelimit";
import { sanitizeForPrompt } from "@/lib/sanitize";
import { parseModelJson } from "@/lib/schemas";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(request: Request) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) return NextResponse.json({ error: "로그인이 필요해요." }, { status: 401 });
  if (Number(request.headers.get("content-length")) > 4_200_000)
    return NextResponse.json({ error: "첨부 파일은 4MB까지 읽을 수 있어요." }, { status: 413 });

  const form = await request.formData().catch(() => null);
  const rawCriteria = form?.getAll("criterion") ?? [];
  const criteria = SubmissionCriteria.safeParse(rawCriteria);
  const pasted = form?.get("draft");
  const file = form?.get("document");
  const rawSections = form?.get("sections");
  const sections = SubmissionSections.safeParse(
    rawSections && !(file instanceof File)
      ? await new Response(rawSections).json().catch(() => null)
      : [],
  );
  if (!criteria.success || !sections.success)
    return NextResponse.json(
      { error: "점검할 과제 조건을 한 줄에 하나씩 입력해 주세요." },
      { status: 400 },
    );
  if (
    file instanceof File &&
    (!/\.(pdf|docx|pptx|txt)$/i.test(file.name) || file.size > 4_000_000 || !file.size)
  )
    return NextResponse.json(
      { error: "4MB 이하의 PDF, DOCX, PPTX, TXT 파일을 첨부해 주세요." },
      { status: 400 },
    );
  if (!(file instanceof File) && !(typeof pasted === "string" && pasted.trim().length >= 20))
    return NextResponse.json(
      { error: "점검할 문서를 올리거나 본문을 20자 이상 넣어 주세요." },
      { status: 400 },
    );
  const notIncluded = await guardDraftHelper(ownerId);
  if (notIncluded) return notIncluded;
  const blocked = await guardRateLimit("ai", ownerId, { aiReserveUsd: AI_RESERVE_USD.wizard });
  if (blocked) return blocked;

  let draft = typeof pasted === "string" ? pasted.trim() : "";
  if (file instanceof File) {
    const uploadBlocked = await guardRateLimit("upload", ownerId);
    if (uploadBlocked) return uploadBlocked;
    try {
      const parsed = await parseDocument({
        ownerId,
        filename: file.name,
        bytes: new Uint8Array(await file.arrayBuffer()),
      });
      assertDocumentContent(parsed);
      draft = parsed.text.trim();
    } catch (error) {
      if (error instanceof ProviderBillingError)
        return NextResponse.json({ error: error.message }, { status: 502 });
      return NextResponse.json(
        { error: "파일의 본문을 읽지 못했어요. 본문을 붙여 넣거나 다른 파일을 골라 주세요." },
        { status: 422 },
      );
    }
  }
  if (draft.length < 20 || draft.length > MAX_SUBMISSION_CHARS)
    return NextResponse.json(
      { error: "본문이 20~36,000자여야 점검할 수 있어요. 확인할 분량을 나눠 주세요." },
      { status: 422 },
    );

  return await withPlanUsage(ownerId, [{ meter: "helper" }], async () => {
    try {
      const result = await generate({
        tool: "wizard-assignment",
        rulePrompt: loadPrompt("assignment-submission"),
        dynamicContext: "",
        userInput: JSON.stringify({
          criteria: criteria.data.map((requirement, index) => ({
            criterion: index + 1,
            requirement: sanitizeForPrompt(requirement),
          })),
          draft: sanitizeForPrompt(draft),
          ...(sections.data.length ? { sections: sections.data.map(({ id }) => id) } : {}),
        }),
        responseSchema: SubmissionFindings,
        maxTokens: 4800,
        timeoutMs: 55_000,
        temperature: 0.2,
      });
      const { usage, modelId } = result;
      let output: ReturnType<typeof SubmissionFindings.parse> | undefined;
      try {
        output = parseModelJson(SubmissionFindings, result.text);
        return NextResponse.json(
          {
            checks: reconcileSubmissionFindings(criteria.data, draft, output, sections.data),
            modelId,
            checkedAt: new Date().toISOString(),
          },
          { headers: { "Cache-Control": "private, no-store" } },
        );
      } finally {
        await logGenerationUsage({
          owner_id: ownerId,
          tool: "assignment-submission",
          model_id: modelId,
          model_provider: getModelVendor(modelId),
          input_tokens: usage.inputTokens,
          output_tokens: usage.outputTokens,
          cache_read_tokens: usage.cacheReadTokens,
          cache_creation_tokens: usage.cacheCreationTokens,
          cost_usd: estimateCost(usage, modelId),
          status: output ? "ok" : "error",
          payload: { phase: "submission-review", criteriaCount: criteria.data.length },
        });
      }
    } catch (error) {
      if (error instanceof ProviderBillingError)
        return NextResponse.json({ error: error.message }, { status: 502 });
      return NextResponse.json(
        { error: "점검을 끝내지 못했어요. 잠시 후 다시 시도해 주세요." },
        { status: 502 },
      );
    }
  });
}
