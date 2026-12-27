import "server-only";
import { z } from "zod";
import { effectiveExamComposition, effectiveExamRequest } from "@/lib/course-exam";
import { getExamProfile } from "@/lib/data/course-exams";
import { hasUnreadablePdfPages } from "@/lib/parsers/content";
import { type KindCounts, QuizComposition, resolveQuizComposition } from "@/lib/quiz-composition";
import { PAPER_MAX_BLANKS } from "@/lib/services/exam-paper";
import { hasUsableMaterialText, type QuestionKind } from "@/lib/services/quiz";
import { getAdminSupabase } from "@/lib/supabase/admin";

/** What a student may ask for when making questions, whichever AI writes them. */
export const QuizRequestBody = z.object({
  examId: z.string().uuid().nullable().optional(),
  examScopeRevision: z.number().int().positive().optional(),
  composition: QuizComposition.nullable().optional(),
  difficulty: z.enum(["쉬움", "보통", "어려움"]).default("보통"),
  // 최대 50 — UI는 1·3·5·10·20·30·50 chip + 자유 입력 1~50. 50개는 청크 분할·보충 호출로 생성.
  count: z.number().int().min(1).max(50).default(5),
  // kinds·scope는 옵션 — 빈 배열·빈 문자열이면 종전 동작(객관식만, 자료 전체)
  kinds: z
    .array(z.enum(["multiple-choice", "short-answer", "essay"]))
    .max(3)
    .default([]),
  scope: z.string().max(200).default(""),
  // 의도 조정 한 줄 요청 — scope(범위)와 분리. 강조·형식·톤 힌트. 자료 밖 생성은 서비스/프롬프트 가드가 거부.
  intentNote: z.string().max(120).default(""),
  // 묶음 출제 — primary 자료 외 추가 자료 UUID들. UI에서 같은 강의 안 자료 다중 선택.
  // 합쳐서 60,000자까지. owner 검증은 라우트에서 한 번 더.
  extraMaterialIds: z.array(z.string().uuid()).max(5).default([]),
  // "paper": exam-paper format with figures, worked steps and server-checked keys.
  style: z.enum(["classic", "paper"]).default("classic"),
  // Paper only: weak spots, new types, or a mix of both (about 6 to 4).
  paperMode: z.enum(["mix", "weak", "new"]).default("mix"),
});
export type QuizRequest = z.infer<typeof QuizRequestBody>;

function refuse(status: number, error: string) {
  return { ok: false as const, status, error };
}

interface QuizRequestMaterial {
  id: string;
  course_id: string | null;
  title: string;
  type: string;
  full_text: string | null;
  page_count: number | null;
  mime_type: string | null;
}

export type ResolvedQuizRequest =
  | { ok: false; status: number; error: string }
  /** An exam file: its questions are copied out as they are, never generated. */
  | { ok: true; kind: "exam"; materialId: string }
  | {
      ok: true;
      kind: "generate";
      primary: QuizRequestMaterial;
      extras: QuizRequestMaterial[];
      materialsInOrder: QuizRequestMaterial[];
      courseDefaultRequest: string;
      count: number;
      kinds: QuestionKind[];
      kindCounts: KindCounts | undefined;
    };

/** Checks ownership, course, exam scope and composition before any question is written. */
export async function resolveQuizRequest(
  ownerId: string,
  materialId: string,
  body: QuizRequest,
): Promise<ResolvedQuizRequest> {
  const admin = getAdminSupabase();
  // primary + extra 모두 한 번에 조회. owner 검증 자동.
  const allIds = [materialId, ...body.extraMaterialIds.filter((id) => id !== materialId)];
  const { data: materialsData, error: fetchErr } = await admin
    .from("materials")
    .select("id, course_id, title, type, full_text, page_count, mime_type")
    .in("id", allIds)
    .eq("owner_id", ownerId);

  if (fetchErr || !materialsData || materialsData.length === 0) {
    return refuse(404, "자료를 찾을 수 없어요");
  }

  // primary가 첫 번째여야 함 (제목·course_id 박힐 자료). DB 순서 보장 X → 직접 정렬.
  const primary = materialsData.find((m) => m.id === materialId);
  if (!primary) {
    return refuse(404, "선택한 자료를 찾을 수 없어요");
  }
  const extras = materialsData.filter((m) => m.id !== materialId);
  const materialsInOrder = [primary, ...extras];
  if (
    new Set(allIds).size !== materialsData.length ||
    extras.some((m) => !primary.course_id || m.course_id !== primary.course_id)
  )
    return refuse(400, "같은 과목의 본인 자료만 선택해주세요.");
  if (
    body.examScopeRevision !== undefined &&
    (!primary.course_id ||
      materialsInOrder.some(
        (m) =>
          m.type === "exam" ||
          !hasUsableMaterialText((m.full_text ?? "").replace(/^=== Page \d+ ===$/gm, "")) ||
          hasUnreadablePdfPages(m.full_text ?? ""),
      ))
  )
    return refuse(422, "시험 범위에 있는 자료의 본문과 연결 상태를 확인해주세요.");
  if (primary.type === "exam") {
    if (extras.length)
      return refuse(
        400,
        "기출 원문은 자료별로 가져와요. 여러 파일을 하나로 풀려면 합쳐서 등록해주세요.",
      );
    return { ok: true, kind: "exam", materialId: primary.id };
  }
  if (extras.some((m) => m.type === "exam"))
    return refuse(400, "기출 자료는 원문 문제 가져오기로 따로 풀어주세요.");
  let courseDefaultRequest = "";
  let savedComposition: z.infer<typeof QuizComposition> | null = null;
  try {
    if (primary.course_id) {
      const profile = await getExamProfile(ownerId, primary.course_id, body.examId);
      if (
        body.examScopeRevision !== undefined &&
        (profile.revision !== body.examScopeRevision ||
          profile.scopeMaterialIds[0] !== primary.id ||
          profile.scopeMaterialIds.length !== materialsInOrder.length ||
          !profile.scopeMaterialIds.every((id) => allIds.includes(id)))
      )
        return refuse(409, "시험 범위가 바뀌었어요. 시험 준비에서 연결 자료를 다시 확인해주세요.");
      courseDefaultRequest = effectiveExamRequest(profile);
      if (body.examScopeRevision !== undefined) {
        const formats = profile.noticeHighlights?.scopeFormats ?? [];
        if (formats.length)
          courseDefaultRequest = [
            courseDefaultRequest,
            ...formats.map(({ scope, format }) => `${scope}: ${format}`),
          ]
            .filter(Boolean)
            .join("\n");
      }
      savedComposition = effectiveExamComposition(profile);
    }
  } catch {
    return refuse(503, "과목 기본 요청을 확인하지 못했어요. 다시 시도해주세요.");
  }

  if (body.examId && !primary.course_id)
    return refuse(400, "시험 설정이 연결된 과목의 자료를 선택해주세요.");
  // A paper counts blanks and picks its own answer formats: a classic composition or
  // question kinds would only distort the count.
  const composition =
    body.style === "paper"
      ? null
      : body.composition === undefined
        ? savedComposition
        : body.composition;
  const resolved = composition ? resolveQuizComposition(composition) : null;
  if (resolved && !resolved.ok) return refuse(400, resolved.error);
  const count = resolved?.ok
    ? resolved.total
    : body.style === "paper"
      ? Math.min(body.count, PAPER_MAX_BLANKS)
      : body.count;
  const kinds = body.style === "paper" ? [] : resolved?.ok ? resolved.kinds : body.kinds;
  const kindCounts: KindCounts | undefined = resolved?.ok ? resolved.counts : undefined;
  return {
    ok: true,
    kind: "generate",
    primary,
    extras,
    materialsInOrder,
    courseDefaultRequest,
    count,
    kinds,
    kindCounts,
  };
}
