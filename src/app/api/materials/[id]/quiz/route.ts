import { after, NextResponse } from "next/server";
import { ZodError, z } from "zod";
import { AI_RESERVE_USD } from "@/lib/ai-budget";
import { getOwnerId, UnauthorizedError } from "@/lib/auth";
import { effectiveExamComposition, effectiveExamRequest } from "@/lib/course-exam";
import { getExamProfile } from "@/lib/data/course-exams";
import { markJobError, markJobRunning, recordJobCheckpoint } from "@/lib/data/jobs";
import { enqueueMeteredJob } from "@/lib/data/metered-jobs";
import { hasUnreadablePdfPages } from "@/lib/parsers/content";
import { type KindCounts, QuizComposition, resolveQuizComposition } from "@/lib/quiz-composition";
import { guardRateLimit } from "@/lib/ratelimit";
import { logServerError } from "@/lib/server-log";
import { PAPER_MAX_BLANKS } from "@/lib/services/exam-paper";
import { hasUsableMaterialText, runQuizGeneration } from "@/lib/services/quiz";
import { runRecoveredMaterialJob } from "@/lib/services/recover-material-job";
import { studentMessage } from "@/lib/student-error";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 300;

const RequestBody = z.object({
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

/**
 * 자료 기반 퀴즈 생성 — 비동기.
 *
 * 동작:
 *  1) 자료 owner 검증
 *  2) jobs에 pending 행 등록 (같은 자료+quiz active 있으면 재사용)
 *  3) 즉시 jobId 응답
 *  4) after()의 서비스가 결과와 완료를 함께 저장하고 실패 시 markJobError
 *
 * 폴링: GET /api/jobs/{jobId}
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  let ownerId: string;
  try {
    ownerId = await getOwnerId();
  } catch (e) {
    if (e instanceof UnauthorizedError) {
      return NextResponse.json({ ok: false, error: e.message }, { status: 401 });
    }
    throw e;
  }

  const blocked = await guardRateLimit("ai", ownerId, { aiReserveUsd: AI_RESERVE_USD.quiz });
  if (blocked) return blocked;

  const { id: materialId } = await params;

  let body: z.infer<typeof RequestBody>;
  try {
    const json = await req.json();
    body = RequestBody.parse(json);
  } catch (e) {
    return NextResponse.json(
      {
        ok: false,
        error: studentMessage(
          e instanceof ZodError ? e.issues[0]?.message : e,
          "입력한 내용을 다시 확인해 주세요.",
        ),
      },
      { status: 400 },
    );
  }

  const admin = getAdminSupabase();
  // primary + extra 모두 한 번에 조회. owner 검증 자동.
  const allIds = [materialId, ...body.extraMaterialIds.filter((id) => id !== materialId)];
  const { data: materialsData, error: fetchErr } = await admin
    .from("materials")
    .select("id, course_id, title, type, full_text, page_count, mime_type")
    .in("id", allIds)
    .eq("owner_id", ownerId);

  if (fetchErr || !materialsData || materialsData.length === 0) {
    return NextResponse.json({ ok: false, error: "자료를 찾을 수 없어요" }, { status: 404 });
  }

  // primary가 첫 번째여야 함 (제목·course_id 박힐 자료). DB 순서 보장 X → 직접 정렬.
  const primary = materialsData.find((m) => m.id === materialId);
  if (!primary) {
    return NextResponse.json({ ok: false, error: "선택한 자료를 찾을 수 없어요" }, { status: 404 });
  }
  const extras = materialsData.filter((m) => m.id !== materialId);
  const materialsInOrder = [primary, ...extras];
  if (
    new Set(allIds).size !== materialsData.length ||
    extras.some((m) => !primary.course_id || m.course_id !== primary.course_id)
  )
    return NextResponse.json(
      { ok: false, error: "같은 과목의 본인 자료만 선택해주세요." },
      { status: 400 },
    );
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
    return NextResponse.json(
      { ok: false, error: "시험 범위에 있는 자료의 본문과 연결 상태를 확인해주세요." },
      { status: 422 },
    );
  if (primary.type === "exam") {
    if (extras.length)
      return NextResponse.json(
        {
          ok: false,
          error: "기출 원문은 자료별로 가져와요. 여러 파일을 하나로 풀려면 합쳐서 등록해주세요.",
        },
        { status: 400 },
      );
    const queued = await enqueueMeteredJob(
      { meter: "summary" },
      {
        ownerId,
        materialId: primary.id,
        tool: "quiz",
        inputParams: { materialId: primary.id, mode: "extract-exam" },
      },
    );
    if (!queued.ok) return queued.response;
    const { job, isNew } = queued;
    if (isNew) after(() => runRecoveredMaterialJob(job));
    return NextResponse.json({ ok: true, jobId: job.id, reused: !isNew, status: job.status });
  }
  if (extras.some((m) => m.type === "exam"))
    return NextResponse.json(
      { ok: false, error: "기출 자료는 원문 문제 가져오기로 따로 풀어주세요." },
      { status: 400 },
    );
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
        return NextResponse.json(
          {
            ok: false,
            error: "시험 범위가 바뀌었어요. 시험 준비에서 연결 자료를 다시 확인해주세요.",
          },
          { status: 409 },
        );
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
    return NextResponse.json(
      { ok: false, error: "과목 기본 요청을 확인하지 못했어요. 다시 시도해주세요." },
      { status: 503 },
    );
  }

  if (body.examId && !primary.course_id)
    return NextResponse.json(
      { ok: false, error: "시험 설정이 연결된 과목의 자료를 선택해주세요." },
      { status: 400 },
    );
  // A paper counts blanks and picks its own answer formats: a classic composition or
  // question kinds would only distort the count.
  const composition =
    body.style === "paper"
      ? null
      : body.composition === undefined
        ? savedComposition
        : body.composition;
  const resolved = composition ? resolveQuizComposition(composition) : null;
  if (resolved && !resolved.ok)
    return NextResponse.json({ ok: false, error: resolved.error }, { status: 400 });
  const count = resolved?.ok
    ? resolved.total
    : body.style === "paper"
      ? Math.min(body.count, PAPER_MAX_BLANKS)
      : body.count;
  const kinds = body.style === "paper" ? [] : resolved?.ok ? resolved.kinds : body.kinds;
  const kindCounts: KindCounts | undefined = resolved?.ok ? resolved.counts : undefined;
  // 작업 큐 등록 (난이도·개수·kinds·scope·extraIds 다른 요청도 primary 자료면 1개만)
  const queued = await enqueueMeteredJob(
    { meter: "question", units: count },
    {
      ownerId,
      materialId: primary.id,
      tool: "quiz",
      inputParams: {
        materialId: primary.id,
        examId: body.examId ?? null,
        difficulty: body.difficulty,
        count,
        kinds,
        kindCounts: kindCounts ?? null,
        scope: body.scope,
        intentNote: body.intentNote,
        examInstruction: courseDefaultRequest,
        extraMaterialIds: extras.map((m) => m.id),
        style: body.style,
        paperMode: body.paperMode,
      },
    },
  );
  if (!queued.ok) return queued.response;
  const { job, isNew } = queued;

  if (!isNew) {
    const existingCounts = job.inputParams.kindCounts;
    if (
      job.inputParams.courseExamProfile ||
      (job.inputParams.examId ?? null) !== (body.examId ?? null) ||
      Number(job.inputParams.count) !== count ||
      job.inputParams.difficulty !== body.difficulty ||
      JSON.stringify(
        [...(Array.isArray(job.inputParams.kinds) ? job.inputParams.kinds : [])].sort(),
      ) !== JSON.stringify([...kinds].sort()) ||
      job.inputParams.scope !== body.scope ||
      job.inputParams.intentNote !== body.intentNote ||
      (job.inputParams.style ?? "classic") !== body.style ||
      (body.style === "paper" && (job.inputParams.paperMode ?? "mix") !== body.paperMode) ||
      job.inputParams.examInstruction !== courseDefaultRequest ||
      JSON.stringify(
        [
          ...(Array.isArray(job.inputParams.extraMaterialIds)
            ? job.inputParams.extraMaterialIds
            : []),
        ].sort(),
      ) !== JSON.stringify(extras.map((m) => m.id).sort()) ||
      (kindCounts
        ? !existingCounts ||
          Object.entries(kindCounts).some(
            ([k, v]) => (existingCounts as Record<string, unknown>)[k] !== v,
          )
        : Boolean(existingCounts))
    )
      return NextResponse.json(
        {
          ok: false,
          error: "같은 자료의 다른 구성으로 문제를 만드는 중이에요. 완료 후 다시 시도해주세요.",
        },
        { status: 409 },
      );
    return NextResponse.json({ ok: true, jobId: job.id, reused: true, status: job.status });
  }

  after(async () => {
    try {
      if (!(await markJobRunning({ jobId: job.id, ownerId }))) return;
      await recordJobCheckpoint({
        jobId: job.id,
        ownerId,
        stage: "generating-quiz",
        progress: 45,
      });
      const result = await runQuizGeneration({
        jobExecution: { jobId: job.id, retryCount: 0 },
        ownerId,
        courseId: primary.course_id ?? null,
        materials: materialsInOrder.map((m) => ({
          materialId: m.id,
          title: m.title,
          type: m.type,
          fullText: m.full_text ?? "",
          pageCount: m.page_count ?? null,
          mimeType: m.mime_type ?? null,
        })),
        parserWarnings: [],
        difficulty: body.difficulty,
        requestedCount: count,
        kinds,
        kindCounts,
        scope: body.scope,
        intentNote: body.intentNote,
        examInstruction: courseDefaultRequest,
        style: body.style,
        paperMode: body.paperMode,
      });

      if (!result.ok) {
        logServerError("[materials.quiz] job failed", result.error);
        await markJobError({
          jobId: job.id,
          ownerId,
          errorMessage: studentMessage(result.error, "문제를 만들지 못했어요. 다시 시도해 주세요."),
        });
        return;
      }
    } catch (e) {
      logServerError("[materials.quiz] job failed", e);
      const msg = studentMessage(e, "문제를 만들지 못했어요. 다시 시도해 주세요.");
      await markJobError({ jobId: job.id, ownerId, errorMessage: msg });
    }
  });

  return NextResponse.json({ ok: true, jobId: job.id, reused: false, status: "pending" });
}
