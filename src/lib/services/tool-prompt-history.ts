import "server-only";
import type { AssignmentChatReplyT, AssignmentChatRequestT } from "@/lib/assignment-chat";
import { countTokens } from "@/lib/tokens";
import type { ToolTurn } from "@/lib/tool-conversations";

export function compactToolText(text: string, budget: number) {
  if (countTokens(text) <= budget) return text;
  const kept = text.split(/(?<=\n)/u);
  let result = "";
  for (const part of kept) {
    if (countTokens(result + part) > budget) {
      let rest = part;
      while (rest.length && countTokens(result + rest) > budget)
        rest = rest.slice(0, Math.floor(rest.length * 0.75));
      return (result + rest).trimEnd();
    }
    result += part;
  }
  return result;
}

export function toolReplyText(reply: AssignmentChatReplyT) {
  return [
    reply.heading,
    ...reply.sections.map((section) => [section.label, section.text].filter(Boolean).join("\n")),
    reply.question,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function toolPromptHistory(
  first: ToolTurn | null,
  previous: ToolTurn[],
  currentId: string,
  prompt: string,
  mode: ToolTurn["mode"],
): AssignmentChatRequestT["messages"] {
  type Message = AssignmentChatRequestT["messages"][number];
  const firstMessage = first && first.id !== currentId ? compactToolText(first.prompt, 1000) : null;
  const current: Message = { role: "user", content: prompt };
  const history: Message[] = [];
  let budget = 4600 - countTokens(prompt) - countTokens(firstMessage ?? "");
  for (const turn of [...previous].reverse()) {
    if (turn.id === currentId || turn.state !== "done" || !turn.reply || history.length >= 8)
      continue;
    const answer = compactToolText(toolReplyText(turn.reply), 650);
    const question = turn.id === first?.id ? "" : compactToolText(turn.prompt, 650);
    const cost = countTokens(answer) + countTokens(question);
    if (cost > budget) break;
    budget -= cost;
    if (question) history.unshift({ role: "user", content: question.slice(0, 3800) });
    history.splice(question ? 1 : 0, 0, { role: "assistant", content: answer.slice(0, 3800) });
  }
  if (firstMessage) history.unshift({ role: "user", content: firstMessage.slice(0, 3800) });
  // A brand-new work-result conversation may start with a summary request and no earlier message.
  if (!history.length || mode === "chat" || history[0].role !== "user") history.push(current);
  if (history[0].role !== "user") history.unshift(current);
  return history;
}
