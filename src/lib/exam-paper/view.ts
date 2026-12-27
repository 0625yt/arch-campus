import type { AnswerFormat, ExamFigureT, PaperItemT } from "./schema";

// Display helpers for exam-paper items with no schema library, for client screens.

/** The figure a sub-question is answered from: its own, else its group's. */
export function itemFigure(item: Pick<PaperItemT, "figure" | "group">): ExamFigureT | undefined {
  return item.figure ?? item.group.figure;
}

/** Default input hints, matched to the reference paper's input guide. */
export const FORMAT_HINT: Record<AnswerFormat, string> = {
  select: "",
  ox: "",
  number: "숫자 (무한대는 inf)",
  "number-set": "예: 1, -5",
  expression: "예: 2*3^n + (-2)^n",
  sequence: "예: a-c-b-d",
  set: "예: a, c",
  edges: "예: ab, ac, bd",
  "edge-sequence": "예: ef, bd, ac",
  text: "",
};
