import "server-only";
import { estimateCost, generate, getModelVendor } from "@/lib/claude";
import { InstructionProposal, validateInstructionProposal } from "@/lib/exam-instructions";
import { sanitizePromptField } from "@/lib/prompt-safety";
import { loadStandalonePrompt } from "@/lib/prompts";
import { parseModelJson } from "@/lib/schemas";
import { getAdminSupabase } from "@/lib/supabase/admin";

export async function analyzeExamInstructions(ownerId: string, text: string) {
  const response = await generate({
    tool: "exam-extract",
    dynamicContext:
      "출제 안내 해석 제안. 저장과 문제 생성은 사용자의 확인 이후 별도 단계로 진행한다.",
    responseSchema: InstructionProposal,
    maxTokens: 8000,
    temperature: 0,
    rulePrompt: loadStandalonePrompt("exam-instructions"),
    userInput: `<professor_notice>${sanitizePromptField(text, 20000)}</professor_notice>`,
  });
  const logged = await getAdminSupabase()
    .from("generations")
    .insert({
      owner_id: ownerId,
      tool: "exam-extract",
      model_id: response.modelId,
      model_provider: getModelVendor(response.modelId),
      status: "ok",
      input_tokens: response.usage.inputTokens,
      output_tokens: response.usage.outputTokens,
      cache_read_tokens: response.usage.cacheReadTokens,
      cache_creation_tokens: response.usage.cacheCreationTokens,
      cost_usd: estimateCost(response.usage, response.modelId),
      payload: { instructionAnalysis: true },
    });
  if (logged.error) throw new Error("안내 해석 기록을 저장하지 못했어요.");
  const proposal = parseModelJson(InstructionProposal, response.text);
  return { proposal, warnings: validateInstructionProposal(proposal, text) };
}
