import { after, NextResponse } from "next/server";
import { ZodError, z } from "zod";
import { runQuizJob, runSummarizeJob, stripExt } from "@/app/api/materials/route";
import { AI_RESERVE_USD } from "@/lib/ai-budget";
import { pickRequestContext, recordAudit } from "@/lib/audit";
import { getOwnerId, UnauthorizedError } from "@/lib/auth";
import { enqueueJob, markJobError } from "@/lib/data/jobs";
import {
  materialUploadFingerprint,
  reuseMaterialRegistration,
} from "@/lib/data/material-registrations";
import { recordUploadFailure } from "@/lib/data/operation-incidents";
import { parseDocument, parserUsesModel } from "@/lib/parsers";
import { assertDocumentContent } from "@/lib/parsers/content";
import { guardRateLimit, type RateLimitErrBody } from "@/lib/ratelimit";
import { logServerError } from "@/lib/server-log";
import { dispatchMaterialJob } from "@/lib/services/dispatch-material-job";
import type { Difficulty } from "@/lib/services/quiz";
import { finishWithoutSummary } from "@/lib/services/skip-summary";
import {
  assertRegistrableUploads,
  downloadMaterialFile,
  UploadNotRegistrableError,
} from "@/lib/storage";
import { studentMessage } from "@/lib/student-error";
import { SUMMARY_SCOPES } from "@/lib/summary-scope";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { isOwnedMaterialPath } from "@/lib/upload-policy";
import { claimUpload } from "@/lib/upload-quota";

/** 현재 파서가 읽지 못하는 구형 Office/HWP 계열. 최신 OOXML은 직접 추출한다. */
const REJECT_EXTENSIONS = new Set(["ppt", "doc", "xls", "hwp", "hwpx", "odt", "odp", "rtf"]);
function shouldRejectExt(filename: string): boolean {
  const dot = filename.lastIndexOf(".");
  if (dot === -1) return false;
  return REJECT_EXTENSIONS.has(filename.slice(dot + 1).toLowerCase());
}

export const runtime = "nodejs";
export const maxDuration = 300;

const ALLOWED_TYPES = ["lecture", "assignment", "exam", "team", "syllabus", "notice"] as const;
type MaterialType = (typeof ALLOWED_TYPES)[number];

// ~1.8MB of Korean UTF-8, under the 4.5MB request limit with room for the rest.
const MAX_LOCAL_TRANSCRIPT_CHARS = 600_000;

const Body = z.object({
  /** /api/materials/upload-url이 발급한 storagePath. owner-prefix가 박혀있어야 통과 */
  storagePath: z.string().min(1).max(500),
  /** 원본 파일명 (UI 표시·확장자 파싱·title fallback) */
  filename: z.string().min(1).max(300),
  /** 클라이언트가 PUT할 때 사용한 mimeType. 파서가 분기 판단에 씀 */
  mimeType: z.string().max(200).optional(),
  /** UploadZone이 라우팅에 쓸 materialId — upload-url 응답으로 받음 */
  materialId: z.string().uuid(),
  courseId: z.string().uuid().optional(),
  studyPeriod: z.enum(["midterm", "final"]).optional(),
  title: z.string().max(200).optional(),
  type: z.enum(ALLOWED_TYPES).optional(),
  difficulty: z.enum(["쉬움", "보통", "어려움"]).optional(),
  // 명시한 개수는 API 호출자의 업로드 시 출제 요청이다.
  count: z.coerce.number().int().min(1).max(50).optional(),
  /** 업로드 모달에서 사용자가 입력한 한 줄 요약 요청. 120자 cap. */
  intentNote: z.string().max(120).optional(),
  summaryScope: z.enum(SUMMARY_SCOPES).optional(),
  /**
   * PDF page transcription made by the student's own AI in the desktop app.
   * The parser uses it only if every page checks out; otherwise it reads the PDF itself.
   */
  localTranscript: z.string().min(1).max(MAX_LOCAL_TRANSCRIPT_CHARS).optional(),
  /** The desktop app will write the summary with the student's own AI once the text is stored. */
  ownAiSummary: z.boolean().optional(),
});

interface PipelineOk {
  ok: true;
  materialId: string;
  parser: string;
  pageCount: number | null;
  jobs: {
    summarize?: { id: string; status: "pending" | "running" | "done" | "error" | "cancelled" };
    quiz?: { id: string; status: "pending" | "running" | "done" | "error" | "cancelled" };
  };
}

interface PipelineErr {
  ok: false;
  error: string;
  reason?: string;
}

/**
 * Direct upload 후속 처리.
 *
 * 클라이언트가 Supabase Storage에 직접 PUT한 다음 호출. 흐름:
 *
 *   1) 인증
 *   2) storagePath가 ownerId prefix인지 검증 — RLS 우회 service-role을 쓰므로 필수
 *   3) Storage에서 파일 다운로드
 *   4) 파싱 (실패는 placeholder)
 *   5) materials 행 INSERT (id = 클라이언트가 받은 materialId)
 *   6) 요약 또는 기출 추출 작업을 백그라운드에서 실행
 *
 * 기존 /api/materials POST(멀티파트)와 5단계 이후는 동일 — runSummarizeJob·runQuizJob을
 * 그대로 import해서 재사용.
 */
export async function POST(
  req: Request,
): Promise<NextResponse<PipelineOk | PipelineErr | RateLimitErrBody>> {
  let ownerId: string;
  try {
    ownerId = await getOwnerId();
  } catch (e) {
    if (e instanceof UnauthorizedError) {
      return NextResponse.json({ ok: false, error: e.message }, { status: 401 });
    }
    throw e;
  }

  // ★ direct-upload 동선도 Sonnet × 2를 트리거 — POST /api/materials와 동일하게 두 버킷 가드.
  const uploadBlock = await guardRateLimit("upload", ownerId);
  if (uploadBlock) return uploadBlock;

  let body: z.infer<typeof Body>;
  try {
    const raw = await req.json();
    body = Body.parse(raw);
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

  // Text files whose summary comes from the student's own AI never reach a paid model.
  const usesOurAi =
    !body.ownAiSummary ||
    body.type === "exam" ||
    body.count !== undefined ||
    [body].some((file) => parserUsesModel(file));
  if (usesOurAi) {
    const aiBlock = await guardRateLimit("ai", ownerId, { aiReserveUsd: AI_RESERVE_USD.material });
    if (aiBlock) return aiBlock;
  }

  // storagePath가 본인 영역인지 확인 — admin.ts §4-1 storage 가드
  if (!isOwnedMaterialPath(ownerId, body.storagePath)) {
    return NextResponse.json(
      { ok: false, error: "다른 사용자 영역엔 접근할 수 없어요" },
      { status: 403 },
    );
  }

  // 구형 Office/HWP는 외부 변환기 없이 본문을 안정적으로 읽을 수 없다.
  if (shouldRejectExt(body.filename)) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "구형 Office·HWP 파일은 바로 읽을 수 없어요. DOCX·PPTX·XLSX 또는 PDF로 저장한 뒤 다시 올려주세요.",
      },
      { status: 422 },
    );
  }

  try {
    await assertRegistrableUploads({
      ownerId,
      materialId: body.materialId,
      paths: [body.storagePath],
    });
  } catch (e) {
    if (!(e instanceof UploadNotRegistrableError)) throw e;
    return NextResponse.json({ ok: false, error: e.message }, { status: e.status });
  }

  const mimeType = body.mimeType ?? "application/octet-stream";
  const originalFiles = [{ storagePath: body.storagePath, filename: body.filename }];
  const admin = getAdminSupabase();
  if (body.courseId) {
    const course = await admin
      .from("courses")
      .select("id")
      .eq("id", body.courseId)
      .eq("owner_id", ownerId)
      .maybeSingle();
    if (course.error) {
      recordUploadFailure({
        ownerId,
        filenames: [body.filename],
        files: originalFiles,
        stage: "register-material",
        message: `과목 조회 실패 (${course.error.code})`,
      });
      return NextResponse.json(
        { ok: false, error: "과목을 확인하지 못했어요. 다시 시도해주세요." },
        { status: 503 },
      );
    }
    if (!course.data)
      return NextResponse.json(
        { ok: false, error: "자료를 등록할 과목을 찾을 수 없어요." },
        { status: 404 },
      );
  }
  // macOS file names arrive decomposed (NFD); store NFC so Korean search and sorting match.
  const title = ((body.title ?? "").trim() || stripExt(body.filename)).normalize("NFC");
  const type: MaterialType = body.type ?? "lecture";
  const summaryScope = type === "exam" ? undefined : body.summaryScope;
  const uploadFingerprint = materialUploadFingerprint({
    mode: "single",
    courseId: body.courseId ?? null,
    ...(body.courseId && body.studyPeriod ? { studyPeriod: body.studyPeriod } : {}),
    title,
    type,
    difficulty: body.difficulty ?? "보통",
    count: body.count ?? 10,
    intentNote: body.intentNote?.trim() ?? "",
    ...(summaryScope && summaryScope !== "full" ? { summaryScope } : {}),
    sources: [{ storagePath: body.storagePath, filename: body.filename, mimeType }],
  });

  // 1) materials 행 즉시 INSERT (placeholder — full_text·page_count는 after()에서 채움)
  //    parse를 응답 전에 돌리면 5~15초 걸려 사용자가 dock을 못 보고 페이지 이동 시
  //    fetch가 abort되어 after()가 등록조차 안 됨. INSERT만 먼저 박고 빨리 응답한 뒤
  //    Storage download + parse + 잡 실행은 after()에 위임.
  const quota = await claimUpload({
    ownerId,
    materialId: body.materialId,
    courseId: body.courseId,
    isExam: type === "exam",
    requestedQuestions: body.count,
    ownAiSummary: body.ownAiSummary,
  });
  if (!quota.ok) return quota.response;
  const skipReason = body.ownAiSummary ? "own-ai" : "quota";
  const { upload } = quota;
  const { data: material, error: materialErr } = await admin
    .from("materials")
    .insert({
      id: body.materialId,
      owner_id: ownerId,
      course_id: body.courseId ?? null,
      study_period: body.courseId ? (body.studyPeriod ?? null) : null,
      title,
      type,
      original_filename: body.filename,
      mime_type: mimeType,
      storage_path: body.storagePath,
      page_count: null,
      full_text: null,
    })
    .select("id")
    .single();

  if (materialErr || !material) {
    await upload.claim?.release();
    if (materialErr?.code === "23505") {
      try {
        const existing = await reuseMaterialRegistration({
          ownerId,
          materialId: body.materialId,
          fingerprint: uploadFingerprint,
          expectQuiz: type !== "exam" && body.count !== undefined,
          legacySingle: {
            storagePath: body.storagePath,
            filename: body.filename,
            courseId: body.courseId ?? null,
          },
        });
        if (existing.kind === "reused")
          return NextResponse.json({
            ok: true,
            materialId: body.materialId,
            parser: "registered",
            pageCount: existing.pageCount,
            jobs: existing.jobs,
          });
        return NextResponse.json(
          {
            ok: false,
            error:
              existing.kind === "pending"
                ? "자료 등록을 준비하고 있어요. 잠시 후 자료 목록을 확인해주세요."
                : "이미 다른 조건으로 등록된 자료예요. 자료 목록에서 확인해주세요.",
          },
          { status: 409 },
        );
      } catch {
        recordUploadFailure({
          ownerId,
          filenames: [body.filename],
          files: originalFiles,
          stage: "register-material",
          message: "기존 등록 상태를 조회하지 못했어요.",
        });
        return NextResponse.json(
          { ok: false, error: "등록 상태를 확인하지 못했어요. 잠시 후 다시 시도해주세요." },
          { status: 503 },
        );
      }
    }
    recordUploadFailure({
      ownerId,
      filenames: [body.filename],
      files: originalFiles,
      stage: "register-material",
      message: materialErr
        ? `자료 등록 실패 (${materialErr.code})`
        : "등록된 자료를 찾을 수 없어요.",
    });
    return NextResponse.json(
      { ok: false, error: "자료를 등록하지 못했어요. 원본 파일을 유지한 채 다시 시도해주세요." },
      { status: 500 },
    );
  }
  upload.claim?.keep("material");

  // 감사 로그 (fire-and-forget) — PIPA 24h 대응
  const ctx = pickRequestContext(req);
  void recordAudit({
    ownerId,
    action: "material.upload",
    targetType: "material",
    targetId: material.id,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
    metadata: { filename: body.filename, mimeType, type },
  });

  // 2) 잡 enqueue도 응답 전에 — dock 폴링이 즉시 잡음
  const [summaryJob, quizEnqueue] = await Promise.all([
    type === "exam"
      ? Promise.resolve(null)
      : enqueueJob({
          id: upload.summaryJobId,
          ownerId,
          materialId: material.id,
          tool: "summarize",
          inputParams: {
            ...(upload.summaryAllowed ? {} : { skipSummary: skipReason }),
            materialId: material.id,
            title,
            type,
            intentNote: body.intentNote,
            summaryScope,
            uploadFingerprint,
            uploadQuiz: body.count !== undefined,
            ...(body.count !== undefined && upload.questionCount === 0
              ? { skipQuiz: "quota" }
              : {}),
          },
        }),
    type === "exam" || upload.questionCount > 0
      ? enqueueJob({
          id: upload.quizJobId,
          ownerId,
          materialId: material.id,
          tool: "quiz",
          inputParams: {
            uploadFingerprint,
            ...(type === "exam" ? { mode: "extract-exam" } : {}),
            materialId: material.id,
            difficulty: body.difficulty ?? "보통",
            count: upload.questionCount || 10,
            kindCounts: upload.kindCounts,
          },
        })
      : null,
  ]).catch(async (error: unknown) => {
    await upload.claim?.release();
    throw error;
  });
  const uploadJobs = [summaryJob, quizEnqueue].filter((entry) => entry !== null);

  // 3) 무거운 작업 전부 백그라운드: download → parseDocument → summarize/quiz
  //    PDF·최신 Office·이미지·텍스트를 여기서 직접 추출한다.
  after(async () => {
    let bytes: Uint8Array;
    try {
      bytes = await downloadMaterialFile(body.storagePath, ownerId);
    } catch (e) {
      logServerError("[materials.finalize] original download failed", e);
      const errMsg = "원본 파일을 읽지 못했어요. 다시 올려 주세요.";
      await Promise.all(uploadJobs.map(({ job }) => markBgJobError(job.id, ownerId, errMsg)));
      return;
    }

    let parsed: Awaited<ReturnType<typeof parseDocument>>;
    try {
      parsed = await parseDocument({
        ownerId,
        bytes,
        filename: body.filename,
        mimeType,
        localTranscript: body.localTranscript,
      });
      assertDocumentContent(parsed);
    } catch (e) {
      logServerError("[materials.finalize] text extraction failed", e);
      const errMsg = studentMessage(e, "본문을 추출하지 못했어요. 다른 파일로 다시 올려 주세요.");
      await Promise.all(uploadJobs.map(({ job }) => markBgJobError(job.id, ownerId, errMsg)));
      return;
    }

    // parse 결과로 materials row 보정
    const { error: saveError } = await admin
      .from("materials")
      .update({
        page_count: parsed.pageCount ?? null,
        full_text: parsed.sanitizedText,
      })
      .eq("id", material.id)
      .eq("owner_id", ownerId);
    if (saveError) {
      const message = "추출한 본문을 저장하지 못했어요. 다시 시도해주세요.";
      await Promise.all(uploadJobs.map(({ job }) => markBgJobError(job.id, ownerId, message)));
      return;
    }

    // Slow OCR must not consume the generation jobs' entire function lifetime.
    if (!upload.summaryAllowed) {
      if (summaryJob)
        await finishWithoutSummary({ jobId: summaryJob.job.id, ownerId, reason: skipReason }).catch(
          // A stale job is cleaned up later; it must not fall back to the paid model here.
          (error) => logServerError("[materials.finalize] summary skip failed", error),
        );
      if (type === "exam" && quizEnqueue) {
        await markJobError({
          jobId: quizEnqueue.job.id,
          ownerId,
          errorMessage:
            "이번 달 AI 요약 한도를 다 써서 기출문제를 가져오지 못했어요. 자료는 저장했어요.",
        });
        return;
      }
    }
    const runSummary = summaryJob && upload.summaryAllowed;
    const [summaryDispatched, quizDispatched] = await Promise.all([
      runSummary ? dispatchMaterialJob({ ownerId, jobId: summaryJob.job.id }) : true,
      quizEnqueue ? dispatchMaterialJob({ ownerId, jobId: quizEnqueue.job.id }) : true,
    ]);
    if (runSummary && !summaryDispatched)
      await runSummarizeJob({
        jobId: summaryJob.job.id,
        ownerId,
        materialId: material.id,
        title,
        type,
        fullText: parsed.text,
        sanitizedText: parsed.sanitizedText,
        pageCount: parsed.pageCount ?? null,
        parserWarnings: parsed.warnings,
        intentNote: body.intentNote?.trim() || undefined,
        summaryScope,
      });
    if (quizEnqueue && !quizDispatched)
      await runQuizJob({
        jobId: quizEnqueue.job.id,
        ownerId,
        materialId: material.id,
        courseId: body.courseId ?? null,
        title,
        type,
        fullText: parsed.text,
        sanitizedText: parsed.sanitizedText,
        pageCount: parsed.pageCount ?? null,
        mimeType: parsed.mimeType,
        parserWarnings: parsed.warnings,
        difficulty: (body.difficulty ?? "보통") as Difficulty,
        requestedCount: upload.questionCount || 10,
        kindCounts: upload.kindCounts,
      });
  });

  return NextResponse.json({
    ok: true,
    materialId: material.id,
    parser: "pending",
    pageCount: null,
    jobs: {
      ...(summaryJob
        ? { summarize: { id: summaryJob.job.id, status: summaryJob.job.status } }
        : {}),
      ...(quizEnqueue ? { quiz: { id: quizEnqueue.job.id, status: quizEnqueue.job.status } } : {}),
    },
  });
}

async function markBgJobError(jobId: string, ownerId: string, message: string): Promise<void> {
  await markJobError({ jobId, ownerId, errorMessage: message });
}
