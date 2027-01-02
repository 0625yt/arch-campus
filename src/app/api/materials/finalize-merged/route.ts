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
import { detectMergeMode, mergeAsText, mergePdfs } from "@/lib/merge-files";
import { parserUsesModel } from "@/lib/parsers";
import { guardRateLimit, type RateLimitErrBody } from "@/lib/ratelimit";
import { logServerError } from "@/lib/server-log";
import { dispatchMaterialJob } from "@/lib/services/dispatch-material-job";
import type { Difficulty } from "@/lib/services/quiz";
import { finishWithoutSummary } from "@/lib/services/skip-summary";
import {
  assertRegistrableUploads,
  downloadMaterialFile,
  UploadNotRegistrableError,
  uploadMergedPdf,
} from "@/lib/storage";
import { studentMessage } from "@/lib/student-error";
import { SUMMARY_SCOPES } from "@/lib/summary-scope";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { isOwnedMaterialPath } from "@/lib/upload-policy";
import { claimUpload } from "@/lib/upload-quota";

/** 현재 파서가 읽지 못하는 구형 Office/HWP 계열. 최신 OOXML은 직접 추출한다. */
const REJECT_EXTENSIONS = new Set(["ppt", "doc", "xls", "hwp", "hwpx", "odt", "odp", "rtf"]);
function hasUnsupportedFile(filenames: string[]): boolean {
  return filenames.some((name) => {
    const dot = name.lastIndexOf(".");
    if (dot === -1) return false;
    return REJECT_EXTENSIONS.has(name.slice(dot + 1).toLowerCase());
  });
}

export const runtime = "nodejs";
export const maxDuration = 300;

const ALLOWED_TYPES = ["lecture", "assignment", "exam", "team", "syllabus", "notice"] as const;
type MaterialType = (typeof ALLOWED_TYPES)[number];

const SourceFile = z.object({
  storagePath: z.string().min(1).max(500),
  filename: z.string().min(1).max(300),
  mimeType: z.string().max(200).optional(),
});

const Body = z.object({
  /** primary material — quizzes/summaries가 이 materialId에 묶임. 1번째 파일 권장. */
  materialId: z.string().uuid(),
  /** 합칠 파일 목록 — 2개 이상. 첫 번째가 primary 파일 (제목·확장자 기준). */
  sources: z.array(SourceFile).min(2).max(10),
  courseId: z.string().uuid().optional(),
  studyPeriod: z.enum(["midterm", "final"]).optional(),
  /** 머지된 자료 제목 — 미지정 시 primary filename + "외 N개" */
  title: z.string().max(200).optional(),
  type: z.enum(ALLOWED_TYPES).optional(),
  difficulty: z.enum(["쉬움", "보통", "어려움"]).optional(),
  count: z.coerce.number().int().min(1).max(50).optional(),
  /** 업로드 모달에서 사용자가 입력한 한 줄 요약 요청. 120자 cap. */
  intentNote: z.string().max(120).optional(),
  summaryScope: z.enum(SUMMARY_SCOPES).optional(),
  /** The desktop app will write the summary with the student's own AI once the text is stored. */
  ownAiSummary: z.boolean().optional(),
});

interface MergedOk {
  ok: true;
  materialId: string;
  /** "pdf" | "text-concat" — UI에서 안내 */
  mergeMode: "pdf" | "text-concat";
  mergedCount: number;
  jobs: {
    summarize?: { id: string; status: "pending" | "running" | "done" | "error" | "cancelled" };
    quiz?: { id: string; status: "pending" | "running" | "done" | "error" | "cancelled" };
  };
}

interface MergedErr {
  ok: false;
  error: string;
  /** "incompatible" — 형식 섞여서 합칠 수 없음 (클라가 "각각 등록" 폴백 가능) */
  reason?: "incompatible" | "validation" | "internal";
}

/**
 * 멀티 파일을 하나의 자료로 합쳐 등록.
 *
 * 흐름:
 *   1) 인증 + storagePath 모두 본인 영역인지 검증
 *   2) 형식 동질성 판단 (모두 PDF or 모두 비-PDF)
 *   3) 모든 파일 Storage download
 *   4) PDF면 pdf-lib로 merge → 새 PDF storage upload, 비-PDF면 텍스트 concat
 *   5) primary materials 행 INSERT (storage_path는 새 merged path 혹은 primary 원본)
 *   6) summarize/quiz 잡 enqueue + after()로 백그라운드 실행
 *
 * 안전:
 *   - 형식 섞이면 422 + reason="incompatible" → 클라가 "각각 등록" 폴백
 *   - PDF merge 실패 시 500 (호출자가 다시 시도하거나 각각 등록)
 *   - 합쳐진 결과 200K자 cap
 */
export async function POST(
  req: Request,
): Promise<NextResponse<MergedOk | MergedErr | RateLimitErrBody>> {
  let ownerId: string;
  try {
    ownerId = await getOwnerId();
  } catch (e) {
    if (e instanceof UnauthorizedError) {
      return NextResponse.json({ ok: false, error: e.message }, { status: 401 });
    }
    throw e;
  }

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
        reason: "validation",
      },
      { status: 400 },
    );
  }

  // Text files whose summary comes from the student's own AI never reach a paid model.
  const usesOurAi =
    !body.ownAiSummary ||
    body.type === "exam" ||
    body.count !== undefined ||
    body.sources.some((file) => parserUsesModel(file));
  if (usesOurAi) {
    const aiBlock = await guardRateLimit("ai", ownerId, { aiReserveUsd: AI_RESERVE_USD.material });
    if (aiBlock) return aiBlock;
  }

  // 모든 storagePath가 본인 영역인지 검증
  for (const s of body.sources) {
    if (!isOwnedMaterialPath(ownerId, s.storagePath)) {
      return NextResponse.json(
        { ok: false, error: "다른 사용자 영역엔 접근할 수 없어요", reason: "validation" },
        { status: 403 },
      );
    }
  }

  // 구형 Office/HWP는 외부 변환기 없이 본문을 안정적으로 읽을 수 없다.
  if (hasUnsupportedFile(body.sources.map((s) => s.filename))) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "구형 Office·HWP 파일은 바로 읽을 수 없어요. DOCX·PPTX·XLSX 또는 PDF로 저장한 뒤 다시 올려주세요.",
        reason: "incompatible",
      },
      { status: 422 },
    );
  }

  const mimeTypes = body.sources.map((s) => s.mimeType ?? "application/octet-stream");
  const mode = detectMergeMode(mimeTypes);
  if (mode === "incompatible") {
    return NextResponse.json(
      {
        ok: false,
        error: "PDF와 다른 형식은 한 자료로 합칠 수 없어요. 각각 등록해 주세요.",
        reason: "incompatible",
      },
      { status: 422 },
    );
  }

  try {
    await assertRegistrableUploads({
      ownerId,
      materialId: body.materialId,
      paths: body.sources.map((s) => s.storagePath),
    });
  } catch (e) {
    if (!(e instanceof UploadNotRegistrableError)) throw e;
    return NextResponse.json(
      { ok: false, error: e.message, reason: "validation" },
      { status: e.status },
    );
  }

  const originalFiles = body.sources.map(({ storagePath, filename }) => ({
    storagePath,
    filename,
  }));
  const filenames = originalFiles.map(({ filename }) => filename);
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
        filenames,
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
  const primary = body.sources[0];
  const title = (
    (body.title ?? "").trim() || `${stripExt(primary.filename)} 외 ${body.sources.length - 1}개`
  ).normalize("NFC");
  const type: MaterialType = body.type ?? "lecture";
  const summaryScope = type === "exam" ? undefined : body.summaryScope;
  const uploadFingerprint = materialUploadFingerprint({
    mode: "merged",
    courseId: body.courseId ?? null,
    ...(body.courseId && body.studyPeriod ? { studyPeriod: body.studyPeriod } : {}),
    title,
    type,
    difficulty: body.difficulty ?? "보통",
    count: body.count ?? 10,
    intentNote: body.intentNote?.trim() ?? "",
    ...(summaryScope && summaryScope !== "full" ? { summaryScope } : {}),
    sources: body.sources.map((s) => ({
      storagePath: s.storagePath,
      filename: s.filename,
      mimeType: s.mimeType ?? "application/octet-stream",
    })),
  });

  // primary mimeType — pdf merge면 application/pdf, text-concat이면 첫 파일의 mime
  const finalMimeType =
    mode === "pdf" ? "application/pdf" : (primary.mimeType ?? "application/octet-stream");

  // materials row 즉시 INSERT (full_text·page_count·storage_path는 after()에서 보정)
  // storage_path는 일단 primary 원본으로 잡고, pdf merge 성공 시 새 path로 update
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
      original_filename: title,
      upload_sources: originalFiles,
      mime_type: finalMimeType,
      storage_path: primary.storagePath,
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
        });
        if (existing.kind === "reused")
          return NextResponse.json({
            ok: true,
            materialId: body.materialId,
            mergeMode: mode,
            mergedCount: body.sources.length,
            jobs: existing.jobs,
          });
        return NextResponse.json(
          {
            ok: false,
            error:
              existing.kind === "pending"
                ? "자료 등록을 준비하고 있어요. 잠시 후 자료 목록을 확인해주세요."
                : "이미 다른 조건으로 등록된 자료예요. 자료 목록에서 확인해주세요.",
            reason: "validation",
          },
          { status: 409 },
        );
      } catch {
        recordUploadFailure({
          ownerId,
          filenames,
          files: originalFiles,
          stage: "register-material",
          message: "기존 등록 상태를 조회하지 못했어요.",
        });
        return NextResponse.json(
          {
            ok: false,
            error: "등록 상태를 확인하지 못했어요. 잠시 후 다시 시도해주세요.",
            reason: "internal",
          },
          { status: 503 },
        );
      }
    }
    recordUploadFailure({
      ownerId,
      filenames,
      files: originalFiles,
      stage: "register-material",
      message: materialErr
        ? `자료 등록 실패 (${materialErr.code})`
        : "등록된 자료를 찾을 수 없어요.",
    });
    return NextResponse.json(
      {
        ok: false,
        error: "자료를 등록하지 못했어요. 원본 파일을 유지한 채 다시 시도해주세요.",
        reason: "internal",
      },
      { status: 500 },
    );
  }
  upload.claim?.keep("material");

  // 감사 로그
  const ctx = pickRequestContext(req);
  void recordAudit({
    ownerId,
    action: "material.upload",
    targetType: "material",
    targetId: material.id,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
    metadata: {
      filename: title,
      mimeType: finalMimeType,
      type,
      merged: true,
      mergedCount: body.sources.length,
      mergeMode: mode,
    },
  });

  // 잡 enqueue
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

  // 백그라운드: download all → merge → update materials → 잡 실행
  // PDF·최신 Office·이미지·텍스트를 직접 추출한다.
  after(async () => {
    let downloaded: Array<{ filename: string; mimeType: string; bytes: Uint8Array }>;
    try {
      downloaded = await Promise.all(
        body.sources.map(async (s) => ({
          filename: s.filename,
          mimeType: s.mimeType ?? "application/octet-stream",
          bytes: await downloadMaterialFile(s.storagePath, ownerId),
        })),
      );
    } catch (e) {
      logServerError("[materials.finalize] original download failed", e);
      const errMsg = "원본 파일을 읽지 못했어요. 다시 올려 주세요.";
      await Promise.all(uploadJobs.map(({ job }) => markBgJobError(job.id, ownerId, errMsg)));
      return;
    }

    let merged: Awaited<ReturnType<typeof mergePdfs>>;
    try {
      merged =
        mode === "pdf"
          ? await mergePdfs(downloaded, ownerId)
          : await mergeAsText(downloaded, ownerId);
    } catch (e) {
      logServerError("[materials.finalize-merged] merge failed", e);
      const errMsg = studentMessage(
        e,
        "파일을 합치지 못했어요. 각각 등록하거나 다시 시도해 주세요.",
      );
      await Promise.all(uploadJobs.map(({ job }) => markBgJobError(job.id, ownerId, errMsg)));
      return;
    }

    // PDF merge 성공 시 합쳐진 PDF를 새 storage path에 upload
    let finalStoragePath = primary.storagePath;
    if (merged.mode === "pdf" && merged.mergedPdfBytes) {
      try {
        const uploaded = await uploadMergedPdf({
          ownerId,
          materialId: material.id,
          bytes: merged.mergedPdfBytes,
        });
        finalStoragePath = uploaded.storagePath;
      } catch (e) {
        const message = "합쳐진 원본을 저장하지 못했어요. 각각 등록하거나 다시 시도해주세요.";
        console.error("merged PDF upload 실패:", e instanceof Error ? e.message : String(e));
        await Promise.all(uploadJobs.map(({ job }) => markBgJobError(job.id, ownerId, message)));
        return;
      }
    }

    // materials row 보정 (storage_path는 PDF 합본이 생겼으면 그쪽, mimeType도 같이)
    const { error: saveError } = await admin
      .from("materials")
      .update({
        page_count: merged.pageCount,
        full_text: merged.sanitizedText,
        storage_path: finalStoragePath,
        ...(merged.mode === "pdf" ? { mime_type: "application/pdf" } : {}),
      })
      .eq("id", material.id)
      .eq("owner_id", ownerId);
    if (saveError) {
      const message = "합쳐진 본문을 저장하지 못했어요. 다시 시도해주세요.";
      await Promise.all(uploadJobs.map(({ job }) => markBgJobError(job.id, ownerId, message)));
      return;
    }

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
        fullText: merged.text,
        sanitizedText: merged.sanitizedText,
        pageCount: merged.pageCount,
        parserWarnings: merged.warnings,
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
        fullText: merged.text,
        sanitizedText: merged.sanitizedText,
        pageCount: merged.pageCount,
        mimeType: finalMimeType,
        parserWarnings: merged.warnings,
        difficulty: (body.difficulty ?? "보통") as Difficulty,
        requestedCount: upload.questionCount || 10,
        kindCounts: upload.kindCounts,
      });
  });

  return NextResponse.json({
    ok: true,
    materialId: material.id,
    mergeMode: mode,
    mergedCount: body.sources.length,
    jobs: {
      ...(summaryJob
        ? { summarize: { id: summaryJob.job.id, status: summaryJob.job.status } }
        : {}),
      ...(quizEnqueue ? { quiz: { id: quizEnqueue.job.id, status: quizEnqueue.job.status } } : {}),
    },
  });
}

async function markBgJobError(jobId: string, ownerId: string, message: string): Promise<void> {
  const { markJobError } = await import("@/lib/data/jobs");
  await markJobError({ jobId, ownerId, errorMessage: message });
}
