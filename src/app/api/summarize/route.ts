import { NextResponse } from "next/server";
import { AI_RESERVE_USD } from "@/lib/ai-budget";
import { getOwnerId, UnauthorizedError } from "@/lib/auth";
import { ProviderBillingError } from "@/lib/llm-efficiency";
import { MAX_STYLES_PER_REQUEST, STYLE_ORDER, type SummaryStyle } from "@/lib/material-policy";
import { ParserRejectedError, parseDocument } from "@/lib/parsers";
import { withPlanUsage } from "@/lib/plan-quota";
import { guardRateLimit, type RateLimitErrBody } from "@/lib/ratelimit";
import type { SummarizeOutputT } from "@/lib/schemas";
import { logServerError } from "@/lib/server-log";
import { runSummarize } from "@/lib/services/summarize";
import { storeMaterialFile } from "@/lib/storage";
import { StorageQuotaError } from "@/lib/storage-quota";
import { studentMessage } from "@/lib/student-error";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 60;

interface SummarizeResponseOk {
  ok: true;
  materialId: string;
  parser: string;
  pageCount?: number;
  summary: SummarizeOutputT;
  usage: {
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheCreationTokens: number;
    costUsd: number;
  };
}

interface SummarizeResponseError {
  ok: false;
  error: string;
  reason?: string;
}

/**
 * 신규 자료 업로드 + 첫 요약. 라우트의 책임은 "파일을 받아서 materials 행 만들고 본문 뽑기"까지.
 * 모델 호출·검증·캐시 갱신은 lib/services/summarize.ts에 위임.
 */
export async function POST(
  req: Request,
): Promise<NextResponse<SummarizeResponseOk | SummarizeResponseError | RateLimitErrBody>> {
  let ownerId: string;
  try {
    ownerId = await getOwnerId();
  } catch (e) {
    if (e instanceof UnauthorizedError) {
      return NextResponse.json({ ok: false, error: e.message }, { status: 401 });
    }
    throw e;
  }

  // 신규 업로드 + AI 호출 — upload·ai 둘 다 캡. 둘 중 먼저 hit하는 게 작동.
  const uploadBlock = await guardRateLimit("upload", ownerId);
  if (uploadBlock) return uploadBlock;
  const aiBlock = await guardRateLimit("ai", ownerId, { aiReserveUsd: AI_RESERVE_USD.material });
  if (aiBlock) return aiBlock;

  const contentType = req.headers.get("content-type") ?? "";
  let form: FormData;
  try {
    form = await req.formData();
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    console.error("[/api/summarize] formData parse 실패", { contentType, detail });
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
  const stylesField = (form.get("styles") ?? "") as string;

  // styles는 콤마 구분 문자열로 받음 (예: "core,memorize,understand"). 모르는 코드는 버림.
  const styles: SummaryStyle[] = stylesField
    .split(",")
    .map((s) => s.trim())
    .filter((s): s is SummaryStyle => (STYLE_ORDER as readonly string[]).includes(s))
    .slice(0, MAX_STYLES_PER_REQUEST);

  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json(
      { ok: false, error: "파일이 비어 있어요. 파일을 다시 골라 주세요." },
      { status: 400 },
    );
  }

  return await withPlanUsage(
    ownerId,
    [{ meter: "material" }, { meter: "summary" }],
    async (claim) => {
      // 1. Storage 저장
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

      // 2. 파싱 — 거절도 placeholder로 살려서 사용자 결과 끊기지 않게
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
            source: "rejected" as const,
            warnings: [message],
          };
        } else {
          logServerError("[upload] parse failed", e);
          return NextResponse.json(
            {
              ok: false,
              error: studentMessage(
                e,
                "파일 내용을 읽지 못했어요. 다른 파일로 다시 시도해 주세요.",
              ),
            },
            { status: 500 },
          );
        }
      }

      // 3. materials 행 생성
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

      // The file stays in the library even when the summary fails.
      claim.keep("material");

      // 4. 요약 서비스 위임
      const result = await runSummarize({
        ownerId,
        materialId: material.id,
        title,
        type: typeField,
        fullText: parsed.text,
        sanitizedText: parsed.sanitizedText,
        pageCount: parsed.pageCount ?? null,
        parserWarnings: parsed.warnings,
        styles,
      }).catch((error: unknown) => {
        if (error instanceof ProviderBillingError) return error;
        throw error;
      });
      if (result instanceof ProviderBillingError) {
        return NextResponse.json({ ok: false, error: result.message }, { status: 402 });
      }

      if (!result.ok) {
        logServerError("[/api/summarize] failed", result.error);
        // ai 호출 실패·검증 실패 둘 다 클라이언트가 fix 못 함 → 502 통일
        return NextResponse.json(
          {
            ok: false,
            error: studentMessage(result.error, "요약을 만들지 못했어요. 다시 시도해 주세요."),
          },
          { status: 502 },
        );
      }

      return NextResponse.json({
        ok: true,
        materialId: material.id,
        parser: parsed.source,
        pageCount: parsed.pageCount,
        summary: result.summary,
        usage: {
          inputTokens: result.usage.inputTokens,
          outputTokens: result.usage.outputTokens,
          cacheReadTokens: result.usage.cacheReadTokens,
          cacheCreationTokens: result.usage.cacheCreationTokens,
          costUsd: result.costUsd,
        },
      });
    },
  );
}
