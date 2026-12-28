import { describe, expect, it } from "vitest";
import { explainRequest } from "./quiz-question-text";

const choices = [
  { key: "A", text: "기아 현상" },
  { key: "B", text: "호위 효과" },
];

describe("explainRequest", () => {
  it("names the choices by their text, since a retry shows them in another order", () => {
    const text = explainRequest({
      kind: "multiple-choice",
      stem: "무엇이라 하는가?",
      choices,
      answer: "B",
      submitted: "A",
      correct: false,
    });
    expect(text).toContain("왜 틀렸는지");
    expect(text).toContain("정답: 호위 효과");
    expect(text).toContain("내 답: 기아 현상");
  });

  it("leaves out the student's answer when it was right and keeps to the chat limit", () => {
    const text = explainRequest({
      kind: "short-answer",
      stem: "가".repeat(5000),
      answer: "기아 | starvation",
      submitted: "기아",
      correct: true,
    });
    expect(text).not.toContain("내 답");
    expect(text.length).toBeLessThanOrEqual(3500);
  });

  it("carries the passage and the drawn figure, and cuts the passage before the answer", () => {
    const text = explainRequest({
      kind: "multiple-choice",
      stem: "최단 거리는?",
      passage: "| 프로세스 | 시간 |".repeat(400),
      figure: {
        kind: "graph",
        directed: false,
        nodes: [{ id: "a" }, { id: "b" }, { id: "d" }],
        edges: [{ from: "a", to: "b", weight: 3 }],
      },
      choices,
      answer: "B",
      submitted: "A",
      correct: false,
    });
    expect(text).toContain("보기: 기아 현상 / 호위 효과");
    expect(text).toContain("정답: 호위 효과");
    // A node with no link still counts, for example for whether a tour exists.
    expect(text).toContain("정점 a, b, d / 간선 a-b(3)");
    expect(text).toContain("| 프로세스 | 시간 |");
    expect(text.length).toBeLessThanOrEqual(3500);
  });
});
