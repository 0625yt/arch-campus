import { formatShortAnswer } from "@/lib/answer-display";
import type { ExamFigureT } from "@/lib/exam-paper/schema";

/** The material chat takes 4000 characters; the rest is room for the student's own words. */
const MAX_LENGTH = 3500;

/** Graphs and trees are drawn on screen, so the chat gets them as a list of links. */
function figureText(figure: ExamFigureT): string {
  if (figure.kind === "graph") {
    const link = figure.directed ? "→" : "-";
    const edges = figure.edges.map(
      (edge) =>
        `${edge.from}${link}${edge.to}${edge.weight === undefined ? "" : `(${edge.weight})`}`,
    );
    return `그래프(${figure.directed ? "방향 있음" : "방향 없음"}): 정점 ${figure.nodes.map((node) => node.id).join(", ")} / 간선 ${edges.join(", ")}`;
  }
  const children = Object.entries(figure.children).map(
    ([node, kids]) => `${node}의 자식 ${kids.map((kid) => kid ?? "없음").join(", ")}`,
  );
  return `트리(루트 ${figure.root}): ${children.join(" / ")}`;
}

/**
 * The question a student puts to the AI after an answer was checked. It is only built from a
 * graded question: the answer is already on screen, so the AI explains and never solves it.
 */
export function explainRequest(question: {
  kind: "multiple-choice" | "short-answer" | "essay";
  stem: string;
  /** Table, code or data the question is answered from; often not in the material itself. */
  passage?: string | null;
  figure?: ExamFigureT;
  choices?: Array<{ key: string; text: string }> | null;
  answer: string;
  submitted: string | null;
  correct: boolean;
}): string {
  const pick = (key: string | null) =>
    question.choices?.find((choice) => choice.key === key)?.text ?? key;
  const answer =
    question.kind === "short-answer" ? formatShortAnswer(question.answer) : pick(question.answer);
  const head = [
    question.correct
      ? "이 문제의 답이 왜 맞는지 자료를 근거로 쉽게 설명해 주세요."
      : "이 문제를 왜 틀렸는지 자료를 근거로 쉽게 설명해 주세요.",
    "",
    `문제: ${question.stem}`,
    question.choices?.length
      ? `보기: ${question.choices.map((choice) => choice.text).join(" / ")}`
      : null,
    `정답: ${answer}`,
    question.submitted && !question.correct ? `내 답: ${pick(question.submitted)}` : null,
  ]
    .filter((line) => line !== null)
    .join("\n")
    .slice(0, MAX_LENGTH);
  const given = [question.figure && figureText(question.figure), question.passage?.trim()]
    .filter(Boolean)
    .join("\n");
  // Last, so a long passage is what gets cut and never the question or the answer.
  return given ? `${head}\n\n제시문:\n${given}`.slice(0, MAX_LENGTH) : head;
}
