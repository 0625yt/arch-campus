import { describe, expect, it } from "vitest";
import { assignmentDraftIssues } from "@/lib/assignment-draft-review";
import { countTokens } from "@/lib/tokens";
import type { ToolTurn } from "@/lib/tool-conversations";
import { toolPromptHistory } from "./tool-prompt-history";

describe("tool prompt history", () => {
  it("keeps the first question and current question, while excluding failed and oversized history", () => {
    const reply = {
      heading: "검토 결과",
      sections: [
        { label: "근거", text: "표기 단위를 확인하는 내용입니다. ".repeat(220), references: [] },
      ],
      question: "",
      plan: null,
    };
    const first: ToolTurn = {
      id: "first",
      mode: "chat",
      prompt: "사용자 경험 분석 리포트의 출제 조건",
      state: "done",
      reply,
    };
    const newer: ToolTurn[] = Array.from({ length: 20 }, (_, index) => ({
      ...first,
      id: String(index),
      prompt: `지난 질문 ${index}`,
    }));
    newer.push({ ...first, id: "failed", state: "error", prompt: "삭제할 실패 문맥", reply: null });
    const latest = "마지막 질문은 분량보다 근거가 중요할까요?";
    const result = toolPromptHistory(first, newer, "current", latest, "chat");
    expect(result[0]).toEqual({ role: "user", content: first.prompt });
    expect(result.at(-1)).toEqual({ role: "user", content: latest });
    expect(result.some((line) => line.content.includes("실패 문맥"))).toBe(false);
    expect(result.reduce((sum, line) => sum + countTokens(line.content), 0)).toBeLessThanOrEqual(
      4600,
    );
  });
});

describe("export draft preflight", () => {
  it("finds empty sections and only flags citation IDs without a source in that part", () => {
    const result = assignmentDraftIssues([
      {
        id: 1,
        heading: "분석",
        text: "근거를 비교했습니다 [S1-1, S5-1].",
        references: [{ sourceId: "S1-1", quote: "실험 자료에서 확인한 내용" }],
      },
      { id: 2, heading: "결론", text: "[작성할 부분]" },
    ]);
    expect(result).toEqual({
      missing: ["결론"],
      unknownReferences: [{ heading: "분석", ids: ["S5-1"] }],
      sourceCount: 1,
    });
  });
});
