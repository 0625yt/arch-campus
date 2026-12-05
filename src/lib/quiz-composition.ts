import { z } from "zod";

export const QUIZ_KINDS = ["multiple-choice", "short-answer", "essay"] as const;
export type QuizKind = (typeof QUIZ_KINDS)[number];
export type KindCounts = Record<QuizKind, number>;
export const KIND_LABELS: Record<QuizKind, string> = {
  "multiple-choice": "객관식",
  "short-answer": "단답형",
  essay: "서술형",
};
export const emptyKindCounts = (): KindCounts => ({
  "multiple-choice": 0,
  "short-answer": 0,
  essay: 0,
});
const Values = z.object({
  "multiple-choice": z.number().int().min(0).max(100),
  "short-answer": z.number().int().min(0).max(100),
  essay: z.number().int().min(0).max(100),
});
export const CompositionDraft = z.object({
  mode: z.enum(["counts", "percent"]),
  total: z.number().int().min(1).max(50).nullable(),
  values: Values,
});
export type QuizCompositionT = z.infer<typeof CompositionDraft>;

export function resolveQuizComposition(
  input: QuizCompositionT,
):
  | { ok: true; total: number; counts: KindCounts; kinds: QuizKind[] }
  | { ok: false; error: string } {
  const checked = CompositionDraft.safeParse(input);
  if (!checked.success)
    return { ok: false, error: "문제 수는 1~50, 유형별 값은 0 이상의 정수로 입력해주세요." };
  const c = checked.data;
  const sum = QUIZ_KINDS.reduce((n, kind) => n + c.values[kind], 0);
  if (c.mode === "counts") {
    if (sum < 1 || sum > 50) return { ok: false, error: "유형별 문제 수 합계는 1~50이어야 해요." };
    return {
      ok: true,
      total: sum,
      counts: c.values,
      kinds: QUIZ_KINDS.filter((k) => c.values[k] > 0),
    };
  }
  if (sum !== 100)
    return {
      ok: false,
      error: `유형별 비율 합계를 100%로 맞춰주세요. 현재 ${sum}%예요. 나머지 유형을 임의로 정하지 않아요.`,
    };
  if (c.total === null) return { ok: false, error: "비율을 적용할 총문제 수를 입력해주세요." };
  const counts = allocateKindCounts(c.values, c.total);
  const lost = QUIZ_KINDS.filter((k) => c.values[k] > 0 && counts[k] === 0);
  if (lost.length)
    return {
      ok: false,
      error: `${lost.map((k) => KIND_LABELS[k]).join("·")}이 0문항이 돼요. 총문제 수를 늘리거나 비율을 조정해주세요.`,
    };
  return { ok: true, total: c.total, counts, kinds: QUIZ_KINDS.filter((k) => counts[k] > 0) };
}

export const QuizComposition = CompositionDraft.superRefine((value, ctx) => {
  const result = resolveQuizComposition(value);
  if (!result.ok) ctx.addIssue({ code: "custom", message: result.error });
}).transform((value) =>
  value.mode === "counts"
    ? { ...value, total: QUIZ_KINDS.reduce((n, k) => n + value.values[k], 0) }
    : value,
);
export const ExactKindCounts = z.object({
  "multiple-choice": z.number().int().min(0).max(50),
  "short-answer": z.number().int().min(0).max(50),
  essay: z.number().int().min(0).max(50),
});

/** Largest remainder, stable ties by UI order; never lose or add a question. */
export function allocateKindCounts(weights: KindCounts, total: number): KindCounts {
  const sum = QUIZ_KINDS.reduce((n, k) => n + weights[k], 0);
  if (sum <= 0) return emptyKindCounts();
  const counts = emptyKindCounts();
  for (const k of QUIZ_KINDS) counts[k] = Math.floor((weights[k] * total) / sum);
  const ordered = QUIZ_KINDS.map((kind, index) => ({
    kind,
    index,
    remainder: (weights[kind] * total) / sum - counts[kind],
  })).sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  const left = total - QUIZ_KINDS.reduce((n, k) => n + counts[k], 0);
  for (let i = 0; i < left; i++) counts[ordered[i].kind]++;
  return counts;
}
export function addQuotaSpares(counts: KindCounts, spare: number): KindCounts {
  const total = QUIZ_KINDS.reduce((n, k) => n + counts[k], 0);
  const extra = allocateKindCounts(counts, spare);
  return total
    ? (Object.fromEntries(QUIZ_KINDS.map((k) => [k, counts[k] + extra[k]])) as KindCounts)
    : emptyKindCounts();
}
export function missingKindCounts(
  candidates: readonly { kind?: string }[],
  target: KindCounts,
): KindCounts {
  return Object.fromEntries(
    QUIZ_KINDS.map((k) => [
      k,
      Math.max(0, target[k] - candidates.filter((q) => (q.kind ?? "multiple-choice") === k).length),
    ]),
  ) as KindCounts;
}
export function splitKindCounts(counts: KindCounts, sizes: number[]): KindCounts[] {
  let remaining = { ...counts };
  return sizes.map((size) => {
    const batch = allocateKindCounts(remaining, size);
    remaining = Object.fromEntries(
      QUIZ_KINDS.map((k) => [k, remaining[k] - batch[k]]),
    ) as KindCounts;
    return batch;
  });
}

/** Import distribution statements only. Ambiguity is surfaced, not guessed. */
export function parseQuizComposition(
  text: string,
  previousTotal: number | null = null,
): { value: QuizCompositionT | null; error: string | null } {
  const input = text.normalize("NFKC");
  if (input.length > 800)
    return { value: null, error: "유형·개수·비율만 800자 이내로 입력해주세요." };
  const matches = [
    ...input.matchAll(
      /(객관식|선다형|단답형?|서술형?|논술형?)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*(%|퍼센트|문제|문항|개)/g,
    ),
  ];
  if (!matches.length)
    return {
      value: null,
      error: "예: 객관식 10문제, 서술형 10문제 / 총 20문제, 객관식 50%, 서술형 50%",
    };
  const modes = new Set(
    matches.map((m) => (m[3] === "%" || m[3] === "퍼센트" ? "percent" : "counts")),
  );
  if (modes.size !== 1)
    return { value: null, error: "유형별 개수와 비율을 섞지 말고 한 방식으로 입력해주세요." };
  const mode = [...modes][0] as QuizCompositionT["mode"];
  const values = emptyKindCounts(),
    seen = new Set<QuizKind>();
  for (const match of matches) {
    const kind: QuizKind = /객관|선다/.test(match[1])
      ? "multiple-choice"
      : /단답/.test(match[1])
        ? "short-answer"
        : "essay";
    if (seen.has(kind))
      return {
        value: null,
        error: `${KIND_LABELS[kind]}이 중복됐어요. 하나의 값으로 정리해주세요.`,
      };
    seen.add(kind);
    values[kind] = Number(match[2]);
  }
  const totals = [...input.matchAll(/(?:총|전체|합계)\s*(\d+)\s*(?:문제|문항|개)/g)];
  if (new Set(totals.map((m) => m[1])).size > 1)
    return { value: null, error: "서로 다른 총문제 수가 있어요. 하나로 정해주세요." };
  const total = totals.length
    ? Number(totals[0][1])
    : mode === "counts"
      ? QUIZ_KINDS.reduce((n, k) => n + values[k], 0)
      : previousTotal;
  if (mode === "counts" && totals.length && total !== QUIZ_KINDS.reduce((n, k) => n + values[k], 0))
    return { value: null, error: "총문제 수와 유형별 개수 합계가 달라요." };
  const remainder = input
    .replace(
      /(객관식|선다형|단답형?|서술형?|논술형?)\s*[:：]?\s*\d+(?:\.\d+)?\s*(%|퍼센트|문제|문항|개)/g,
      "",
    )
    .replace(/(?:총|전체|합계)\s*\d+\s*(?:문제|문항|개)/g, "")
    .replace(/[\s\p{P}\p{S}]/gu, "");
  if (remainder)
    return { value: null, error: "유형 구성 외의 조건이 있어요. 추가 요청에 따로 입력해주세요." };
  const value: QuizCompositionT = { mode, total, values };
  const resolved = resolveQuizComposition(value);
  return { value, error: resolved.ok ? null : resolved.error };
}
