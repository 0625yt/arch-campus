import "server-only";
import {
  AssignmentChatModelReply,
  type AssignmentChatReplyT,
  type AssignmentChatRequestT,
} from "@/lib/assignment-chat";
import { estimateCost, generate, getModelVendor } from "@/lib/claude";
import { loadPrompt } from "@/lib/prompts";
import { sanitizeForPrompt } from "@/lib/sanitize";
import { parseModelJson } from "@/lib/schemas";
import { compactToolText } from "@/lib/services/tool-prompt-history";
import { prepareWizardSources } from "@/lib/services/wizard-sources";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { ToolJob } from "@/lib/tool-conversations";

export async function runAssignmentChat(
  ownerId: string,
  input: AssignmentChatRequestT,
  context?: { toolLabel?: string; job?: ToolJob | null },
) {
  const answerFormat = input.answerFormat ?? "auto";
  const studentLines = input.messages
    .filter((message) => message.role === "user")
    .map((message) => sanitizeForPrompt(message.content));
  const sources = prepareWizardSources(
    input.files,
    [input.plan?.topic, ...studentLines.slice(-3), input.additionalRequest]
      .filter(Boolean)
      .join(" "),
  );
  const result = await generate({
    tool: "chat-free",
    rulePrompt: loadPrompt("assignment-chat"),
    dynamicContext: "",
    userInput: [
      JSON.stringify({
        mode: input.mode,
        tool: context?.toolLabel,
        answerFormat,
        previousToolWork: context?.job
          ? {
              request: sanitizeForPrompt(compactToolText(context.job.request, 700)),
              result: sanitizeForPrompt(compactToolText(context.job.result, 1800)),
            }
          : undefined,
        previousPlan: input.plan,
        additionalRequest: sanitizeForPrompt(input.additionalRequest ?? ""),
        selectedTool: input.custom && {
          name: sanitizeForPrompt(input.custom.name),
          instructions: sanitizeForPrompt(input.custom.instructions),
        },
        attachments: input.files.map((file, index) => ({
          prefix: `S${index + 1}-`,
          role: file.role,
        })),
        messages: input.messages.map((message) => ({
          role: message.role,
          content: sanitizeForPrompt(message.content),
        })),
      }),
      sources.prompt,
    ].join("\n\n"),
    responseSchema: AssignmentChatModelReply,
    temperature: 0.3,
    maxTokens: 4500,
  });

  let valid = false;
  try {
    const modelReply = parseModelJson(AssignmentChatModelReply, result.text);
    const output: AssignmentChatReplyT = {
      ...modelReply,
      format: answerFormat === "auto" ? modelReply.format : answerFormat,
      requestedFormat: answerFormat,
      modelId: result.modelId,
    };
    if (output.format !== "table") output.tableHeaders = null;
    output.sections = output.sections.map((section) => ({
      ...section,
      references: sources.verify(section.references),
    }));
    const userInputs = studentLines.map(compact);
    const conditionSources = [
      ...userInputs,
      ...input.files.filter((file) => file.role === "brief").map((file) => compact(file.fullText)),
    ];
    if (output.plan) {
      output.plan.studentNotes = output.plan.studentNotes.filter(
        (note) =>
          userInputs.some((line) => line.includes(compact(note))) ||
          input.plan?.studentNotes.some((item) => compact(item) === compact(note)),
      );
      output.plan.confirmedConditions = output.plan.confirmedConditions.filter(
        (condition) =>
          conditionSources.some((line) => line.includes(compact(condition))) ||
          input.plan?.confirmedConditions.some((item) => compact(item) === compact(condition)),
      );
    }
    if (input.mode === "finish") output.question = "";
    valid = true;
    return output;
  } finally {
    const { error } = await getAdminSupabase()
      .from("generations")
      .insert({
        owner_id: ownerId,
        tool: "assignment-chat",
        model_id: result.modelId,
        model_provider: getModelVendor(result.modelId),
        input_tokens: result.usage.inputTokens,
        output_tokens: result.usage.outputTokens,
        cache_read_tokens: result.usage.cacheReadTokens,
        cache_creation_tokens: result.usage.cacheCreationTokens,
        cost_usd: estimateCost(result.usage, result.modelId),
        status: valid ? "ok" : "error",
        payload: { phase: input.mode },
      });
    if (error) console.warn("[assignment-chat] usage log failed", error.message);
  }
}

function compact(text: string) {
  return text.replace(/\s+/g, "").trim();
}
