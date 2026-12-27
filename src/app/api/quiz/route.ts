import { NextResponse } from "next/server";
import { AI_RESERVE_USD } from "@/lib/ai-budget";
import { getOwnerId, UnauthorizedError } from "@/lib/auth";
import { ProviderBillingError } from "@/lib/llm-efficiency";
import { ParserRejectedError, parseDocument } from "@/lib/parsers";
import { type QuotaItem, withPlanUsage } from "@/lib/plan-quota";
import { guardRateLimit, type RateLimitErrBody } from "@/lib/ratelimit";
import { logServerError } from "@/lib/server-log";
import { runExamExtract } from "@/lib/services/exam-extract";
import { type Difficulty, runQuizGeneration } from "@/lib/services/quiz";
import { storeMaterialFile } from "@/lib/storage";
import { StorageQuotaError } from "@/lib/storage-quota";
import { studentMessage } from "@/lib/student-error";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 300;

interface QuizResponseOk {
  ok: true;
  quizId: string;
  materialId: string;
  parser: string;
  pageCount?: number;
  questions: Array<{
    id: number;
    kind: "multiple-choice" | "short-answer" | "essay";
    difficulty: string;
    topic: string;
    stem: string;
    // 객관식 외에는 null
    choices: { key: string; text: string }[] | null;
    hint?: string | null;
  }>;
  total: number;
  watermark: string;
  quality: {
    requested: number;
    generated: number;
    dropped: number;
    limitedBySource: boolean;
    reason: "complete" | "source-limited" | "generation-limited";
  };
  usage: {
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheCreationTokens: number;
    costUsd: number;
  };
}

interface QuizResponseErr {
  ok: false;
  error: string;
  reason?: string;
}

/**
 * 신규 파일 업로드 + 첫 퀴즈. 라우트의 책임은 인증 + 파일 → materials 행까지.
 * 모델 호출·검증·저장은 lib/services/quiz.ts에 위임.
 */
export async function POST(
  req: Request,
): Promise<NextResponse<QuizResponseOk | QuizResponseErr | RateLimitErrBody>> {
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
  const aiBlock = await guardRateLimit("ai", ownerId, { aiReserveUsd: AI_RESERVE_USD.material });
  if (aiBlock) return aiBlock;

  const contentType = req.headers.get("content-type") ?? "";
  let form: FormData;
  try {
    form = await req.formData();
  } catch (e) {
    logServerError("[/api/quiz] formData parse failed", e);
    return NextResponse.json(
      {
        ok: false,
        error: "파일을 전송받지 못했어요. 파일을 다시 골라 올려 주세요.",
        reason: contentType,
      },
      { status: 400 },
    );
  }

  const file = form.get("file");
  const courseId = (form.get("courseId") ?? "") as string;
  const titleField = (form.get("title") ?? "") as string;
  const typeField = (form.get("type") ?? "lecture") as string;
  const difficulty = (form.get("difficulty") ?? "보통") as Difficulty;
  // 1~50 범위로 clamp — UI chip(1·3·5·10·20·30·50) + 자유 입력 모두 커버
  const requestedCount = Math.min(
    Math.max(parseInt(String(form.get("count") ?? "5"), 10) || 5, 1),
    50,
  );
  // kinds는 콤마 구분, scope는 자유 텍스트. 화이트리스트 검증 필수 — prompt injection 방지
  const KIND_ALLOWED = ["multiple-choice", "short-answer", "essay"] as const;
  const kinds = String(form.get("kinds") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s): s is (typeof KIND_ALLOWED)[number] =>
      (KIND_ALLOWED as readonly string[]).includes(s),
    )
    .slice(0, 3);
  const scope = String(form.get("scope") ?? "")
    .trim()
    .slice(0, 200);
  // 의도 조정 한 줄 요청 — scope(범위)와 분리. 120자 cap. 자료 밖 생성은 프롬프트 가드가 거부.
  const intentNote = String(form.get("intentNote") ?? "")
    .trim()
    .slice(0, 120);

  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json(
      { ok: false, error: "파일이 비어 있어요. 파일을 다시 골라 주세요." },
      { status: 400 },
    );
  }

  if (courseId) {
    const owned = await getAdminSupabase()
      .from("courses")
      .select("id")
      .eq("id", courseId)
      .eq("owner_id", ownerId)
      .maybeSingle();
    if (owned.error || !owned.data)
      return NextResponse.json(
        { ok: false, error: "자료를 등록할 본인 과목을 선택해주세요." },
        { status: 404 },
      );
  }
  const work: QuotaItem =
    typeField === "exam" ? { meter: "summary" } : { meter: "question", units: requestedCount };
  return await withPlanUsage(ownerId, [{ meter: "material" }, work], async (claim) => {
    // 1. Storage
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

    // 2. Parse
    let parsed: Awaited<ReturnType<typeof parseDocument>>;
    try {
      parsed = await parseDocument({
        ownerId,
        bytes: uploaded.bytes,
        filename: uploaded.filename,
        mimeType: uploaded.mimeType,
      });
    } catch (e) {
      if (e instanceof ParserRejectedError) {
        const message = studentMessage(e, "파일 내용을 읽지 못했어요.");
        parsed = {
          text: `[자동 추출 실패]\n파일명: ${uploaded.filename}\n사유: ${message}`,
          sanitizedText: `[자동 추출 실패]\n파일명: ${uploaded.filename}\n사유: ${message}`,
          mimeType: uploaded.mimeType,
          source: "rejected",
          warnings: [message],
        };
      } else {
        logServerError("[upload] parse failed", e);
        return NextResponse.json(
          {
            ok: false,
            error: studentMessage(e, "파일 내용을 읽지 못했어요. 다른 파일로 다시 시도해 주세요."),
          },
          { status: 500 },
        );
      }
    }

    // 3. materials 행
    const admin = getAdminSupabase();
    const title = titleField || file.name.replace(/\.[^.]+$/, "");
    const allowedTypes = ["lecture", "assignment", "exam", "team", "syllabus", "notice"] as const;
    const safeType = (allowedTypes as readonly string[]).includes(typeField)
      ? (typeField as (typeof allowedTypes)[number])
      : "lecture";

    const { data: material, error: materialErr } = await admin
      .from("materials")
      .insert({
        owner_id: ownerId,
        course_id: courseId || null,
        title,
        type: safeType,
        original_filename: uploaded.filename,
        mime_type: uploaded.mimeType,
        storage_path: uploaded.storagePath,
        page_count: parsed.pageCount ?? null,
        full_text: parsed.sanitizedText,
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
    // The file stays in the library even when the AI part fails.
    claim.keep("material");

    if (safeType === "exam") {
      const extracted = await runExamExtract({
        ownerId,
        materialId: material.id,
        courseId: courseId || null,
        title,
        fullText: parsed.text,
        sanitizedText: parsed.sanitizedText,
        pageCount: parsed.pageCount ?? null,
      });
      if (!extracted.ok) logServerError("[/api/quiz] exam extract failed", extracted.error);
      if (!extracted.ok)
        return NextResponse.json(
          {
            ok: false,
            error: studentMessage(extracted.error, "기출문제를 읽지 못했어요. 다시 시도해 주세요."),
          },
          { status: 502 },
        );
      if (extracted.result.rejected || !extracted.quizId)
        return NextResponse.json(
          { ok: false, error: "자료에서 기출문제를 찾지 못했어요." },
          { status: 422 },
        );
      const result = extracted.result;
      return NextResponse.json({
        ok: true,
        quizId: extracted.quizId,
        materialId: material.id,
        parser: parsed.source,
        pageCount: parsed.pageCount,
        questions: result.questions.map((q) => ({
          id: q.id,
          kind: q.kind,
          difficulty: "보통",
          topic: "기출 원문",
          stem: q.stem,
          choices: q.choices ?? null,
        })),
        total: result.questions.length,
        watermark: result.watermark,
        quality: {
          requested: result.totalQuestions ?? result.questions.length,
          generated: result.questions.length,
          dropped: 0,
          limitedBySource: result.truncated,
          reason: result.truncated ? "source-limited" : "complete",
        },
        usage: { ...extracted.usage, costUsd: extracted.costUsd },
      });
    }
    // 4. 서비스 호출
    const result = await runQuizGeneration({
      ownerId,
      courseId: courseId || null,
      materials: [
        {
          materialId: material.id,
          title,
          type: typeField,
          fullText: parsed.sanitizedText,
          pageCount: parsed.pageCount ?? null,
          mimeType: parsed.mimeType,
        },
      ],
      parserWarnings: parsed.warnings,
      difficulty,
      requestedCount,
      kinds,
      scope,
      intentNote,
    }).catch((error: unknown) => {
      if (error instanceof ProviderBillingError) return error;
      throw error;
    });
    if (result instanceof ProviderBillingError) {
      return NextResponse.json({ ok: false, error: result.message }, { status: 402 });
    }

    if (result.ok) await claim.settle("question", result.quiz.questions.length);
    if (!result.ok) {
      logServerError("[/api/quiz] generation failed", result.error);
      return NextResponse.json(
        {
          ok: false,
          error: studentMessage(result.error, "문제를 만들지 못했어요. 다시 시도해 주세요."),
          reason: result.status === 422 ? "rejected" : undefined,
        },
        { status: result.status },
      );
    }

    return NextResponse.json({
      ok: true,
      quizId: result.quizId,
      materialId: material.id,
      parser: parsed.source,
      pageCount: parsed.pageCount,
      questions: result.quiz.questions.map((q) => ({
        id: q.id,
        kind: q.kind,
        difficulty: q.difficulty,
        topic: q.topic,
        stem: q.stem,
        choices: q.choices ?? null,
        hint: q.hint,
      })),
      total: result.quiz.questions.length,
      watermark: result.quiz.watermark,
      quality: result.quality,
      usage: {
        inputTokens: result.usage.inputTokens,
        outputTokens: result.usage.outputTokens,
        cacheReadTokens: result.usage.cacheReadTokens,
        cacheCreationTokens: result.usage.cacheCreationTokens,
        costUsd: result.costUsd,
      },
    });
  });
}
