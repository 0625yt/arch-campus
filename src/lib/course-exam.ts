import { z } from "zod";
import { QuizComposition } from "@/lib/quiz-composition";

export const ANSWER_FORMATS = {
  short: "짧은 답",
  sentence: "한 문장",
  paragraph: "한 문단",
  choice: "객관식",
} as const;
export const COGNITIVE_LEVELS = {
  recall: "암기·확인",
  understand: "이해·설명",
  apply: "적용·풀이",
  analyze: "비교·분석",
} as const;
export const RubricCriterion = z.object({
  id: z.string().uuid(),
  label: z.string().trim().min(2).max(200),
  points: z.number().min(0.5).max(100),
});
export const SourceRange = z
  .object({
    materialId: z.string().uuid(),
    fromPage: z.number().int().min(1).max(5000),
    toPage: z.number().int().min(1).max(5000),
  })
  .refine((r) => r.fromPage <= r.toPage, "페이지 시작은 끝보다 클 수 없어요.");
export const MaterialTag = z.object({
  materialId: z.string().uuid(),
  week: z.number().int().min(1).max(52).nullable(),
  unit: z.string().max(100),
  version: z.string().max(80),
});
export const ExamItem = z.object({
  sourceRanges: z.array(SourceRange).max(12).default([]),
  cognitiveLevel: z.enum(["recall", "understand", "apply", "analyze"]).default("understand"),
  topic: z.string().max(100).default(""),
  scenario: z.string().max(240).default(""),
  rubric: z.array(RubricCriterion).max(6).default([]),
  rubricOrigin: z.enum(["teacher", "practice"]).default("practice"),
  id: z.string().uuid().optional(),
  number: z.number().int().min(1).max(50),
  label: z.string().trim().min(2).max(300),
  points: z.number().min(0.5).max(100),
  sourceRequirement: z.string().trim().min(1).max(300),
  materialIds: z.array(z.string().uuid()).max(12),
  answerFormat: z.enum(["short", "sentence", "paragraph", "choice"]),
});
export const ExamScopeFormat = z.object({
  scope: z.string().trim().min(1).max(120),
  format: z.string().trim().min(1).max(100),
});
export const CourseExamProfile = z
  .object({
    revision: z.number().int().min(0),
    examName: z.string().trim().min(1).max(80).default("기본 시험"),
    examRequest: z.string().max(2000).default(""),
    examComposition: QuizComposition.nullable().default(null),
    timeMinutes: z.number().int().min(1).max(600).nullable().default(null),
    materialTags: z.array(MaterialTag).max(100).default([]),
    scopeMaterialIds: z.array(z.uuid()).max(6).default([]),
    professorInstructions: z.string().max(12000),
    noticeHighlights: z
      .object({
        scope: z.string().max(240),
        focus: z.string().max(240),
        format: z.string().max(240),
        scopeFormats: z.array(ExamScopeFormat).max(12).optional(),
      })
      .optional(),
    defaultRequest: z.string().max(2000),
    questionComposition: QuizComposition.nullable().default(null),
    totalPoints: z.number().min(0.5).max(1000).nullable(),
    items: z.array(ExamItem).max(12),
  })
  .superRefine((profile, ctx) => {
    if (new Set(profile.scopeMaterialIds).size !== profile.scopeMaterialIds.length)
      ctx.addIssue({
        code: "custom",
        message: "시험 범위 자료가 중복돼요.",
        path: ["scopeMaterialIds"],
      });
    for (const [index, item] of profile.items.entries()) {
      if (
        item.sourceRanges.some((r) => !item.materialIds.includes(r.materialId)) ||
        new Set(item.sourceRanges.map((r) => r.materialId)).size !== item.sourceRanges.length
      )
        ctx.addIssue({
          code: "custom",
          message: "선택한 자료마다 페이지 범위는 하나만 지정해주세요.",
          path: ["items", index, "sourceRanges"],
        });
      if (
        item.rubric.length &&
        (new Set(item.rubric.map((r) => r.id)).size !== item.rubric.length ||
          Math.abs(item.rubric.reduce((n, r) => n + r.points, 0) - item.points) > 0.001)
      )
        ctx.addIssue({
          code: "custom",
          message: "평가 기준의 배점 합계를 문항 배점과 맞춰주세요.",
          path: ["items", index, "rubric"],
        });
    }
    if (new Set(profile.materialTags.map((m) => m.materialId)).size !== profile.materialTags.length)
      ctx.addIssue({
        code: "custom",
        message: "자료별 주차 정보가 중복됐어요.",
        path: ["materialTags"],
      });
    if (new Set(profile.items.map((i) => i.number)).size !== profile.items.length)
      ctx.addIssue({ code: "custom", message: "문항 번호가 중복되어 있어요", path: ["items"] });
  });
export type CourseExamProfileT = z.infer<typeof CourseExamProfile>;
export type ExamItemT = z.input<typeof ExamItem>;
export type ResolvedExamItem = z.output<typeof ExamItem>;
export type ExamMaterial = {
  id: string;
  title: string;
  readable: boolean;
  pageCount?: number | null;
  fingerprint?: string;
  week?: number | null;
  unit?: string;
  version?: string;
};
export const emptyExamProfile = (): CourseExamProfileT =>
  CourseExamProfile.parse({
    revision: 0,
    professorInstructions: "",
    defaultRequest: "",
    questionComposition: null,
    totalPoints: null,
    items: [],
  });

const normalize = (s: string) =>
  s
    .normalize("NFKC")
    .replace(/[\s\p{P}\p{S}]/gu, "")
    .toLowerCase();

/** Filename numbers are only a suggestion; the editor always exposes the actual bindings. */
export function matchExamMaterials(requirement: string, materials: ExamMaterial[]): string[] {
  if (!normalize(requirement)) return [];
  const week = requirement.match(/(\d+)\s*주차(?:\s*(\d+)\s*[.．])?/);
  if (!week)
    return materials
      .filter((m) => normalize(m.title).includes(normalize(requirement)))
      .map((m) => m.id);
  return materials
    .filter((m) => {
      const title = m.title.normalize("NFKC");
      const file = title.match(/^\s*(\d+)\s*[.．]\s*(\d+)\s*[.．]/);
      const named = title.match(/(\d+)\s*주차(?:\s*(\d+)\s*[.．])?/);
      const tagged = m.week ? ["", String(m.week), m.unit?.match(/^\s*(\d+)\s*[.．]/)?.[1]] : null;
      const match = tagged ?? file ?? named;
      if (!match || Number(match[1]) !== Number(week[1])) return false;
      if (week[2] && Number(match[2]) !== Number(week[2])) return false;
      const requestedTitle = normalize(requirement.slice((week.index ?? 0) + week[0].length));
      return (
        !week[2] ||
        !requestedTitle ||
        normalize(`${title} ${m.unit ?? ""}`).includes(requestedTitle)
      );
    })
    .map((m) => m.id);
}

/** Filename and week matches are suggestions. Only a student's selection enters generation. */
export function suggestExamScopeMaterials(scope: string, materials: ExamMaterial[]) {
  const text = scope.normalize("NFKC");
  const exclusions = /제외|빼고|미포함|(?:은|는)\s*빼/u.test(text);
  // A negative scope needs the student to resolve which part is excluded.
  if (!text.trim() || exclusions) return [];

  const week = /(?<!\d)(\d{1,2})\s*주차/u;
  const range = text.match(
    /(?<!\d)(\d{1,2})\s*(?:주차?\s*)?(?:부터|[~〜～–—-])\s*(\d{1,2})\s*주차/u,
  );
  const exactWeeks = [...text.matchAll(/(?<!\d)(\d{1,2})\s*주차/gu)].map((m) => Number(m[1]));
  const scopeKey = normalize(text);
  return materials.filter((material) => {
    if (!material.readable) return false;
    const title = material.title
      .normalize("NFKC")
      .replace(/\.(pdf|pptx?|docx?|txt|hwp[x]?)$/iu, "");
    const titleKey = normalize(title);
    if (titleKey.length >= 4 && scopeKey.includes(titleKey)) return true;
    const numberedWeek = title.match(/^\s*(\d{1,2})\s*\.\s*\d+\s*\./u);
    const sourceWeek = material.week ?? Number(title.match(week)?.[1] ?? numberedWeek?.[1]);
    if (!Number.isInteger(sourceWeek) || sourceWeek < 1) return false;
    // When a specific section is given, do not suggest every file from that week.
    if (/\d+\s*주차\s+\d+\s*\./u.test(text)) return matchExamMaterials(text, [material]).length > 0;
    return (
      exactWeeks.includes(sourceWeek) ||
      Boolean(range && sourceWeek >= Number(range[1]) && sourceWeek <= Number(range[2]))
    );
  });
}

/** Deterministic import, never silently discard a numbered instruction. Unknown styles stay editable. */
export function parseExamInstructions(text: string, materials: ExamMaterial[]) {
  const items: ResolvedExamItem[] = [];
  const warnings: string[] = [];
  const total = text.match(/총\s*(\d+(?:\.\d+)?)\s*점/);
  const lines = text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  for (const line of lines) {
    if (!/^\d+\s*(?:[.~～-]|번)/.test(line)) {
      const heading =
        /^시험\s*유형\s*및\s*배점.*총\s*\d+.*점.*범위$/.test(line) ||
        /^(?:시험안내|시험범위|시험유형|배점|범위)$/.test(normalize(line));
      if (!heading)
        warnings.push(
          `문항표에 반영되지 않은 안내: ${line} — 추가 요청에 옮기거나 표에 직접 반영해주세요.`,
        );
      continue;
    }
    const row = line.match(
      /^(\d+)(?:\s*[~～-]\s*(\d+))?\s*[.．번)]\s*(.+?)\s*[（(]([^）)]+)[）)]\s*[-–—]\s*(.+)$/,
    );
    const points = row?.[4].match(/(?:각\s*)?(\d+(?:\.\d+)?)\s*점/);
    if (!row || !points) {
      warnings.push(`확인 필요: ${line}`);
      continue;
    }
    const start = Number(row[1]);
    const end = Number(row[2] ?? row[1]);
    if (end < start || end - start > 11 || (end > start && !/각\s*\d/.test(row[4]))) {
      warnings.push(`문항별 배점을 직접 확인해주세요: ${line}`);
      continue;
    }
    const label = row[3].trim();
    const answerFormat = /한\s*문단/.test(label)
      ? "paragraph"
      : /한\s*문장/.test(label)
        ? "sentence"
        : /객관식|선다/.test(label)
          ? "choice"
          : "short";
    for (let number = start; number <= end; number++)
      items.push(
        ExamItem.parse({
          id: crypto.randomUUID(),
          number,
          label,
          points: Number(points[1]),
          sourceRequirement: row[5].trim(),
          materialIds: matchExamMaterials(row[5], materials),
          answerFormat,
        }),
      );
  }
  if (items.length > 12) warnings.push("한 번에 12문항까지 저장할 수 있어요. 범위를 나눠주세요.");
  if (!items.length)
    warnings.push("번호·문항·(배점) - 범위 형식으로 입력하거나 문항을 직접 추가해주세요.");
  if (new Set(items.map((i) => i.number)).size !== items.length)
    warnings.push("문항 번호가 중복되어 있어요.");
  return { items, totalPoints: total ? Number(total[1]) : null, warnings };
}

export function examCoverage(
  profile: Pick<z.input<typeof CourseExamProfile>, "items" | "totalPoints">,
  materials: ExamMaterial[],
) {
  const byId = new Map(materials.map((m) => [m.id, m]));
  const missing = profile.items.filter(
    (i) =>
      !i.materialIds.length ||
      i.materialIds.some((id) => !byId.get(id)?.readable) ||
      (i.sourceRanges ?? []).some(
        (r) =>
          !i.materialIds.includes(r.materialId) ||
          r.fromPage > r.toPage ||
          (byId.get(r.materialId)?.pageCount != null &&
            r.toPage > (byId.get(r.materialId)?.pageCount ?? 0)),
      ),
  );
  const missingNumbers = new Set(missing.map((i) => i.number));
  const ready = profile.items.filter((i) => !missingNumbers.has(i.number));
  const sum = profile.items.reduce((n, i) => n + i.points, 0);
  return {
    ready,
    missing,
    points: ready.reduce((n, i) => n + i.points, 0),
    sum,
    validTotal: profile.totalPoints !== null && Math.abs(sum - profile.totalPoints) < 0.001,
  };
}

export function examKind(format: ExamItemT["answerFormat"]) {
  return format === "choice"
    ? ("multiple-choice" as const)
    : format === "short"
      ? ("short-answer" as const)
      : ("essay" as const);
}

export function effectiveExamRequest(profile: CourseExamProfileT) {
  return [profile.defaultRequest, profile.examRequest]
    .filter(Boolean)
    .join("\n이번 시험의 추가 조건: ");
}
export function effectiveExamComposition(profile: CourseExamProfileT) {
  return profile.examComposition ?? profile.questionComposition;
}
