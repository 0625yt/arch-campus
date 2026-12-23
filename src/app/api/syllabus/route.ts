import { after, NextResponse } from "next/server";
import { AI_RESERVE_USD } from "@/lib/ai-budget";
import { getOwnerId, UnauthorizedError } from "@/lib/auth";
import { enqueueJob, markJobDone, markJobError, markJobRunning } from "@/lib/data/jobs";
import { ParserRejectedError, parseDocument } from "@/lib/parsers";
import { guardRateLimit, type RateLimitErrBody } from "@/lib/ratelimit";
import { inferSemester } from "@/lib/semester";
import { logServerError } from "@/lib/server-log";
import { runSyllabusExtraction } from "@/lib/services/syllabus";
import { storeMaterialFile } from "@/lib/storage";
import { StorageQuotaError } from "@/lib/storage-quota";
import { studentMessage } from "@/lib/student-error";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 60;

interface OkResponse {
  ok: true;
  materialId: string;
  jobId: string;
  status: "pending";
}

interface ErrResponse {
  ok: false;
  error: string;
}

export async function POST(
  req: Request,
): Promise<NextResponse<OkResponse | ErrResponse | RateLimitErrBody>> {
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
  const aiBlock = await guardRateLimit("ai", ownerId, { aiReserveUsd: AI_RESERVE_USD.calendar });
  if (aiBlock) return aiBlock;

  let form: FormData;
  try {
    form = await req.formData();
  } catch (e) {
    logServerError("[upload] formData parse failed", e);
    return NextResponse.json(
      { ok: false, error: "파일을 전송받지 못했어요. 파일을 다시 골라 올려 주세요." },
      { status: 400 },
    );
  }

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json(
      { ok: false, error: "파일이 비어 있어요. 파일을 다시 골라 주세요." },
      { status: 400 },
    );
  }

  const semesterHint = inferSemester().label;

  let uploaded: Awaited<ReturnType<typeof storeMaterialFile>>;
  try {
    uploaded = await storeMaterialFile({
      ownerId,
      file,
      filename: file.name,
      mimeType: file.type,
    });
  } catch (e) {
    logServerError("[upload] store failed", e);
    return NextResponse.json(
      {
        ok: false,
        error: studentMessage(e, "파일을 올리지 못했어요. 잠시 후 다시 시도해 주세요."),
      },
      { status: e instanceof StorageQuotaError ? e.status : 500 },
    );
  }

  const admin = getAdminSupabase();
  const title = file.name.replace(/\.[^.]+$/, "");
  const { data: material, error: materialErr } = await admin
    .from("materials")
    .insert({
      owner_id: ownerId,
      title,
      type: "syllabus",
      original_filename: uploaded.filename,
      mime_type: uploaded.mimeType,
      storage_path: uploaded.storagePath,
      page_count: null,
      full_text: null,
    })
    .select("id")
    .single();

  if (materialErr || !material) {
    logServerError("[upload] material insert failed", materialErr);
    return NextResponse.json(
      { ok: false, error: "자료를 저장하지 못했어요. 잠시 후 다시 시도해 주세요." },
      { status: 500 },
    );
  }

  const { job } = await enqueueJob({
    ownerId,
    materialId: material.id,
    tool: "syllabus-extract",
    inputParams: { materialId: material.id, title, filename: uploaded.filename },
  });

  const bytesForParse = uploaded.bytes.slice();
  const bytesForExtract = uploaded.bytes.slice();
  const mimeType = uploaded.mimeType;

  after(async () => {
    try {
      if (!(await markJobRunning({ jobId: job.id, ownerId }))) return;

      let parsed: Awaited<ReturnType<typeof parseDocument>>;
      try {
        parsed = await parseDocument({
          ownerId,
          bytes: bytesForParse,
          filename: uploaded.filename,
          mimeType,
        });
      } catch (e) {
        if (e instanceof ParserRejectedError) {
          await markJobError({
            jobId: job.id,
            ownerId,
            errorMessage: studentMessage(e, "파일을 읽을 수 없어요. 다시 올려 주세요."),
          });
          return;
        }
        throw e;
      }

      await admin
        .from("materials")
        .update({
          page_count: parsed.pageCount ?? null,
          full_text: parsed.sanitizedText.slice(0, 200_000),
        })
        .eq("id", material.id)
        .eq("owner_id", ownerId);

      if (parsed.sanitizedText.trim().length < 80) {
        await markJobError({
          jobId: job.id,
          ownerId,
          errorMessage: "본문 추출이 너무 짧아 강의계획서를 파싱할 수 없어요",
        });
        return;
      }

      const visionEligible = mimeType === "application/pdf" || mimeType.startsWith("image/");
      const result = await runSyllabusExtraction({
        ownerId,
        materialId: material.id,
        title,
        fullText: parsed.sanitizedText,
        semesterHint,
        fileBytes: visionEligible ? bytesForExtract : undefined,
        fileMediaType: visionEligible ? mimeType : undefined,
      });

      if (!result.ok) {
        logServerError("[syllabus] job failed", result.error);
        await markJobError({
          jobId: job.id,
          ownerId,
          errorMessage: studentMessage(
            result.error,
            "강의계획서를 분석하지 못했어요. 다시 시도해 주세요.",
          ),
        });
        return;
      }

      await markJobDone({
        jobId: job.id,
        ownerId,
        result: {
          extracted: {
            materialId: material.id,
            courseId: result.courseId,
            course: result.course,
            events: result.eventsExtracted,
            usage: { costUsd: result.costUsd },
          },
        },
        modelId: result.modelId,
        usage: result.usage,
        costUsd: result.costUsd,
      });
    } catch (e) {
      logServerError("[syllabus] job failed", e);
      const message = studentMessage(e, "강의계획서를 분석하지 못했어요. 다시 시도해 주세요.");
      await markJobError({ jobId: job.id, ownerId, errorMessage: message });
    }
  });

  return NextResponse.json({ ok: true, materialId: material.id, jobId: job.id, status: "pending" });
}
