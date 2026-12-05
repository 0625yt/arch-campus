import "server-only";
import { collectBriefBullets } from "@/lib/assignment-brief-bullets";
import {
  AssignmentBrief,
  type AssignmentBriefT,
  type AssignmentSourceT,
} from "@/lib/assignment-workspace";
import { estimateCost, generate, getModelVendor } from "@/lib/claude";
import { loadPrompt } from "@/lib/prompts";
import { parseModelJson } from "@/lib/schemas";
import { prepareWizardSources } from "@/lib/services/wizard-sources";
import { getAdminSupabase } from "@/lib/supabase/admin";

export async function readAssignmentBrief(ownerId: string, documents: AssignmentSourceT[]) {
  const sources = prepareWizardSources(documents, "", { complete: true });
  const result = await generate({
    tool: "report-structure",
    rulePrompt: loadPrompt("assignment-brief"),
    dynamicContext: "",
    userInput: sources.prompt,
    responseSchema: AssignmentBrief,
    maxTokens: 4600,
    temperature: 0.2,
  });
  let brief: AssignmentBriefT | undefined;
  try {
    brief = parseModelJson(AssignmentBrief, result.text);
  } finally {
    const { error } = await getAdminSupabase()
      .from("generations")
      .insert({
        owner_id: ownerId,
        tool: "assignment-brief",
        model_id: result.modelId,
        model_provider: getModelVendor(result.modelId),
        input_tokens: result.usage.inputTokens,
        output_tokens: result.usage.outputTokens,
        cache_read_tokens: result.usage.cacheReadTokens,
        cache_creation_tokens: result.usage.cacheCreationTokens,
        cost_usd: estimateCost(result.usage, result.modelId),
        status: brief ? "ok" : "error",
        payload: {},
      });
    if (error) console.warn("[assignment-brief] usage log failed", error.message);
  }
  if (!brief) throw new Error("과제 안내를 정리하지 못했어요.");
  const verified = brief.requirements.flatMap<AssignmentBriefT["requirements"][number]>((item) => {
    const [source] = sources.verify([item]);
    return source ? [{ ...item, quote: source.quote, page: source.page, title: source.title }] : [];
  });
  if (verified.length !== brief.requirements.length) {
    brief.uncertainties = [
      "원문에서 확인하지 못한 조건이 있어요. 빠진 조건이 있는지 안내문을 대조해 주세요.",
      ...brief.uncertainties,
    ].slice(0, 8);
  }
  const normalized = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();
  for (const item of collectBriefBullets(documents)) {
    const quote = normalized(item.quote);
    if (
      !verified.some((candidate) => {
        const other = normalized(candidate.quote);
        return candidate.sourceId === item.sourceId && other.includes(quote);
      })
    )
      verified.push(item);
  }
  if (verified.length > 22 && brief.uncertainties.length < 8)
    brief.uncertainties.push("표시 한도보다 조건이 많아요. 원문에 남은 항목도 확인해 주세요.");
  brief.requirements = verified.slice(0, 22);
  return { brief, modelId: result.modelId };
}
