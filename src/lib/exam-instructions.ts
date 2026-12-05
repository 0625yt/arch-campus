import { z } from "zod";
import { ExamItem, type ExamMaterial, ExamScopeFormat, matchExamMaterials } from "./course-exam";
import { CompositionDraft, resolveQuizComposition } from "./quiz-composition";

export const InstructionProposal = z.object({
  summary: z.string().max(600),
  totalPoints: z.number().min(0.5).max(1000).nullable(),
  timeMinutes: z.number().int().min(1).max(600).nullable(),
  composition: CompositionDraft.nullable(),
  compositionBasis: z.enum(["questions", "points", "unclear", "none"]),
  additionalRequest: z.string().max(2000),
  conditions: z
    .array(
      z.object({
        category: z.enum(["global", "item", "composition"]).optional(),
        readingRole: z.enum(["scope", "focus", "format", "other"]).optional(),
        quote: z.string().min(1).max(1200),
        interpretation: z.string().min(1).max(800),
        needsClarification: z.boolean(),
      }),
    )
    .max(30),
  scopeFormats: z
    .array(ExamScopeFormat.extend({ quote: z.string().trim().min(1).max(350) }))
    .max(12)
    .optional(),
  items: z
    .array(
      z.object({
        number: z.number().int().min(1).max(50),
        label: z.string().min(2).max(300),
        points: z.number().min(0.5).max(100).nullable(),
        sourceRequirement: z.string().max(300).nullable(),
        answerFormat: z.enum(["short", "sentence", "paragraph", "choice"]).nullable(),
        cognitiveLevel: z.enum(["recall", "understand", "apply", "analyze"]).nullable(),
        topic: z.string().max(100),
        quote: z.string().min(1).max(1200),
      }),
    )
    .max(12),
  unresolved: z.array(z.string().min(1).max(400)).max(20),
});
export type InstructionProposalT = z.infer<typeof InstructionProposal>;
const compact = (s: string) => s.normalize("NFKC").replace(/\s+/gu, "");

/** Model proposals remain untrusted; every claimed condition must point into the notice. */
export function validateInstructionProposal(proposal: InstructionProposalT, text: string) {
  const source = compact(text);
  const issues = [
    ...proposal.unresolved,
    ...proposal.conditions
      .filter((c) => c.needsClarification)
      .map((c) => `확인 필요: ${c.interpretation}`),
  ];
  for (const entry of [...proposal.conditions, ...proposal.items, ...(proposal.scopeFormats ?? [])])
    if (!source.includes(compact(entry.quote)))
      throw new Error(
        "안내문에서 일부 해석의 근거를 확인하지 못했어요. 문항표를 직접 확인해주세요.",
      );
  if (new Set(proposal.items.map((i) => i.number)).size !== proposal.items.length)
    throw new Error("해석된 문항 번호가 중복되어 있어요.");
  if (proposal.compositionBasis === "unclear")
    issues.push("비율이 문항 수 기준인지 배점 기준인지 확인해주세요.");
  if (proposal.compositionBasis === "points" && proposal.composition)
    issues.push("배점 비율은 문제 개수로 자동 변환하지 않아요. 문항별 배점을 입력해주세요.");
  if (proposal.composition && proposal.compositionBasis === "questions") {
    const r = resolveQuizComposition(proposal.composition);
    if (!r.ok) issues.push(r.error);
  }
  if (proposal.items.some((i) => i.points === null || !i.sourceRequirement || !i.answerFormat))
    issues.push("배점·범위·답안 형식이 없는 문항을 직접 완성해주세요.");
  if (
    proposal.totalPoints !== null &&
    proposal.items.length &&
    proposal.items.every((i) => i.points !== null) &&
    Math.abs(proposal.items.reduce((n, i) => n + (i.points ?? 0), 0) - proposal.totalPoints) > 0.001
  )
    issues.push("총점과 문항별 배점 합계가 달라요.");
  return [...new Set(issues)];
}

export function applyInstructionProposal(
  proposal: InstructionProposalT,
  materials: ExamMaterial[],
  examRequest = instructionRequest(proposal),
) {
  const items = proposal.items.map((i) => {
    if (i.points === null || !i.sourceRequirement || !i.answerFormat)
      throw new Error("알 수 없는 배점·범위·답안 형식을 먼저 입력해주세요.");
    return ExamItem.parse({
      ...i,
      id: crypto.randomUUID(),
      cognitiveLevel: i.cognitiveLevel ?? "understand",
      materialIds: matchExamMaterials(i.sourceRequirement, materials),
    });
  });
  if (proposal.compositionBasis === "unclear")
    throw new Error("문항 수와 배점 중 비율의 기준을 선택해주세요.");
  const composition = proposal.compositionBasis === "questions" ? proposal.composition : null;
  if (composition) {
    const result = resolveQuizComposition(composition);
    if (!result.ok) throw new Error(result.error);
  }
  return {
    items,
    totalPoints: proposal.totalPoints,
    timeMinutes: proposal.timeMinutes,
    examRequest,
    examComposition: composition,
    noticeHighlights: instructionHighlights(proposal),
  };
}

export function instructionHighlights(proposal: InstructionProposalT) {
  return {
    scope: noticeHighlight(proposal, "scope"),
    focus: noticeHighlight(proposal, "focus"),
    format: noticeHighlight(proposal, "format"),
    ...(proposal.scopeFormats?.length && {
      scopeFormats: proposal.scopeFormats.map(({ scope, format }) => ({ scope, format })),
    }),
  };
}

function noticeHighlight(proposal: InstructionProposalT, role: "scope" | "focus" | "format") {
  return [
    ...new Set(
      proposal.conditions
        .filter((condition) => condition.readingRole === role && !condition.needsClarification)
        .map((condition) => condition.interpretation.trim())
        .filter(Boolean),
    ),
  ]
    .join(" · ")
    .slice(0, 240);
}

export function instructionRequest(proposal: InstructionProposalT) {
  return [
    ...new Set(
      [
        proposal.additionalRequest,
        ...proposal.conditions
          .filter(
            (condition) =>
              !condition.needsClarification &&
              (!condition.category || condition.category === "global"),
          )
          .map((condition) => condition.interpretation),
      ].filter(Boolean),
    ),
  ].join("\n");
}
