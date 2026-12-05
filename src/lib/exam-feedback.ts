import { z } from "zod";
import type { QuizQuestionT } from "./schemas";

export const RubricFeedback = z.object({
  status: z.enum(["reviewed", "unavailable"]),
  origin: z.enum(["teacher", "practice"]),
  earned: z.number().nonnegative().nullable(),
  maximum: z.number().positive(),
  criteria: z
    .array(
      z.object({
        id: z.string().uuid(),
        label: z.string(),
        earned: z.number().nonnegative(),
        maximum: z.number().positive(),
        reason: z.string(),
        quote: z.string(),
      }),
    )
    .max(6),
  note: z.string(),
});
export type RubricFeedbackT = z.infer<typeof RubricFeedback>;
export const CriterionVerdict = z.object({
  criterionId: z.string().uuid(),
  earned: z.number().nonnegative(),
  reason: z.string().min(2).max(300),
  quote: z.string().max(1200),
});
export function rubricFeedback(
  question: Pick<QuizQuestionT, "exam">,
  submitted: string | null,
  verdicts?: Array<z.infer<typeof CriterionVerdict>>,
): RubricFeedbackT | undefined {
  const rubric = question.exam?.rubric;
  if (!rubric?.length) return undefined;
  const maximum = rubric.reduce((n, c) => n + c.points, 0);
  const unavailable: RubricFeedbackT = {
    status: "unavailable",
    origin: question.exam?.rubricOrigin ?? "practice",
    earned: null,
    maximum,
    criteria: [],
    note: "세부 기준 검토를 완료하지 못했어요. 이 배점은 확정하지 않고 보류합니다.",
  };
  if (Math.abs(maximum - (question.exam?.points ?? 0)) > 0.001) return unavailable;
  if (!submitted?.trim())
    return {
      ...unavailable,
      status: "reviewed",
      earned: 0,
      criteria: rubric.map((r) => ({
        id: r.id,
        label: r.label,
        earned: 0,
        maximum: r.points,
        reason: "답안을 작성하지 않았어요.",
        quote: "",
      })),
      note: "연습용 평가입니다. 실제 교수님의 채점 결과와 다를 수 있어요.",
    };
  if (
    !verdicts ||
    verdicts.length !== rubric.length ||
    new Set(verdicts.map((v) => v.criterionId)).size !== rubric.length ||
    verdicts.some((v) => !rubric.some((r) => r.id === v.criterionId))
  )
    return unavailable;
  const normalized = (s: string) => s.normalize("NFKC").replace(/\s+/gu, "");
  const criteria = rubric.map((r) => {
    const v = verdicts.find((c) => c.criterionId === r.id)!;
    if (
      v.earned > r.points ||
      (v.earned > 0 && (!v.quote.trim() || !normalized(submitted).includes(normalized(v.quote))))
    )
      return null;
    return {
      id: r.id,
      label: r.label,
      earned: v.earned,
      maximum: r.points,
      reason: v.reason,
      quote: v.quote,
    };
  });
  if (criteria.some((c) => c === null)) return unavailable;
  const checked = criteria.filter((c) => c !== null);
  return {
    status: "reviewed",
    origin: unavailable.origin,
    earned: checked.reduce((n, c) => n + c.earned, 0),
    maximum,
    criteria: checked,
    note: "입력한 평가 기준에 따른 AI 연습 피드백입니다. 교수님의 공식 시험 점수가 아닙니다.",
  };
}

export function examPracticePoints(
  results: Array<{ correct: boolean; examPoints?: number; rubricFeedback?: RubricFeedbackT }>,
) {
  let earned = 0,
    maximum = 0,
    pending = 0;
  for (const r of results) {
    if (r.examPoints === undefined) continue;
    if (r.rubricFeedback?.status === "unavailable") {
      pending += r.examPoints;
      continue;
    }
    maximum += r.examPoints;
    earned += r.rubricFeedback?.earned ?? (r.correct ? r.examPoints : 0);
  }
  return { earned, maximum, pending };
}
