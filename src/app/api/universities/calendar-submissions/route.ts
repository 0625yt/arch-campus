import { fileTypeFromBuffer } from "file-type";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import {
  type CalendarSubmissionEvent,
  isSchoolUrl,
  MAX_CALENDAR_FILE_BYTES,
  MIN_SUBMISSION_EVENTS,
  schoolDomain,
  statesYear,
  submissionAcademicYear,
  validateCalendarAnswer,
} from "@/lib/academic-calendar-submission";
import { AI_RESERVE_USD } from "@/lib/ai-budget";
import { tryGetOwnerId } from "@/lib/auth";
import { estimateCost, generate, generateWithFile, getModelVendor } from "@/lib/claude";
import { CalendarPageError, fetchCalendarPageText } from "@/lib/data/calendar-page";
import { logGenerationUsage } from "@/lib/data/generation-log";
import { findProfileSchool } from "@/lib/data/universities";
import { loadStandalonePrompt } from "@/lib/prompts";
import { guardRateLimit, type RateLimitErrBody } from "@/lib/ratelimit";
import { logServerError } from "@/lib/server-log";
import { studentMessage } from "@/lib/student-error";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 60;

const FILE_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
]);
const MAX_PAGE_CHARS = 60_000;
const MODEL_TIMEOUT_MS = 40_000;

type SubmissionResponse =
  | { ok: true; year: number; events: CalendarSubmissionEvent[] }
  | { ok: false; error: string }
  | RateLimitErrBody;

function fail(error: string, status: number): NextResponse<SubmissionResponse> {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function POST(req: Request): Promise<NextResponse<SubmissionResponse>> {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) return fail("로그인이 필요해요", 401);

  // The file limit plus room for the multipart framing.
  if (Number(req.headers.get("content-length")) > MAX_CALENDAR_FILE_BYTES + 64 * 1024) {
    return fail("파일은 4MB까지 올릴 수 있어요.", 413);
  }

  const year = submissionAcademicYear();
  const school = await findProfileSchool(ownerId);
  if (!school) return fail("먼저 학교를 선택해 주세요.", 400);

  const feed = await getAdminSupabase()
    .from("university_calendar_feeds")
    .select("academic_year")
    .eq("university_id", school.id)
    .eq("academic_year", year)
    .maybeSingle();
  if (feed.error) return fail("학교 일정을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.", 500);
  if (feed.data) return fail(`${year} 학사일정이 이미 있어요. 새로고침해 주세요.`, 409);

  const form = await req.formData().catch(() => null);
  const rawUrl = form?.get("url");
  const file = form?.get("file");
  const hasUrl = typeof rawUrl === "string" && rawUrl.trim() !== "";
  const hasFile = file instanceof File && file.size > 0;
  if (hasUrl === hasFile) return fail("주소나 파일 중 하나를 보내 주세요.", 400);

  let url: URL | null = null;
  let domain = "";
  let bytes: Uint8Array | null = null;
  let mediaType = "";
  if (hasUrl) {
    const found = schoolDomain(school.homepage);
    if (!found) return fail("학교 홈페이지를 알 수 없어요. 사진·PDF로 올려 주세요.", 400);
    domain = found;
    url = URL.parse((rawUrl as string).trim());
    if (!url || url.href.length > 2000 || !isSchoolUrl(url, domain)) {
      return fail(`${domain}으로 끝나는 https 주소만 읽을 수 있어요.`, 400);
    }
    url.hash = "";
  } else {
    const upload = file as File;
    if (upload.size > MAX_CALENDAR_FILE_BYTES) return fail("파일은 4MB까지 올릴 수 있어요.", 413);
    bytes = new Uint8Array(await upload.arrayBuffer());
    mediaType = (await fileTypeFromBuffer(bytes))?.mime ?? "";
    if (!FILE_TYPES.has(mediaType)) return fail("사진이나 PDF 파일만 올릴 수 있어요.", 400);
    const uploadBlock = await guardRateLimit("upload", ownerId);
    if (uploadBlock) return uploadBlock;
  }

  const aiBlock = await guardRateLimit("ai", ownerId, { aiReserveUsd: AI_RESERVE_USD.grade });
  if (aiBlock) return aiBlock;

  let pageText: string | null = null;
  if (url) {
    try {
      pageText = (await fetchCalendarPageText(url, domain)).slice(0, MAX_PAGE_CHARS);
    } catch (e) {
      if (e instanceof CalendarPageError) return fail(e.message, 422);
      throw e;
    }
    // No model call for a page that cannot pass validation.
    if (!statesYear(pageText, year)) {
      return fail(`페이지에 ${year}학년도 일정이 보이지 않아요. 사진·PDF로 올려 주세요.`, 422);
    }
  }

  const request = `요청한 학년도: ${year}`;
  const call = {
    tool: "event-parse" as const,
    rulePrompt: loadStandalonePrompt("academic-calendar"),
    dynamicContext: request,
    maxTokens: 16_000,
    temperature: 0,
  };
  let result: Awaited<ReturnType<typeof generate>>;
  try {
    result = bytes
      ? await generateWithFile({
          ...call,
          fileBytes: bytes,
          mediaType,
          abortSignal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
        })
      : await generate({ ...call, userInput: pageText as string, timeoutMs: MODEL_TIMEOUT_MS });
  } catch (e) {
    logServerError("[calendar-submissions] generate failed", e);
    return fail(studentMessage(e, "일정을 읽지 못했어요. 잠시 후 다시 시도해 주세요."), 502);
  }

  const events = validateCalendarAnswer(result.text, year, pageText);
  const enough = events.length >= MIN_SUBMISSION_EVENTS;
  await logGenerationUsage({
    owner_id: ownerId,
    tool: "event-parse",
    model_id: result.modelId,
    model_provider: getModelVendor(result.modelId),
    input_tokens: result.usage.inputTokens,
    output_tokens: result.usage.outputTokens,
    cache_read_tokens: result.usage.cacheReadTokens,
    cache_creation_tokens: result.usage.cacheCreationTokens,
    cost_usd: estimateCost(result.usage, result.modelId),
    status: enough ? "ok" : "rejected",
  }).catch(() => console.error("[calendar-submissions] usage record unavailable"));

  if (!enough) {
    return fail(
      `${year}학년도 일정을 ${MIN_SUBMISSION_EVENTS}개 이상 확인하지 못했어요. 공식 학사일정 전체가 보이는 자료로 다시 시도해 주세요.`,
      422,
    );
  }

  const saved = await getAdminSupabase().rpc("replace_calendar_submission", {
    p_university_id: school.id,
    p_academic_year: year,
    p_user_id: ownerId,
    p_source_url: url?.href ?? null,
    p_source_kind: url ? "url" : "file",
    p_events: events.map((event) => ({ ...event })),
  });
  if (saved.error) {
    logServerError("[calendar-submissions] save failed", saved.error);
    return fail("일정을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.", 500);
  }
  revalidatePath("/dashboard/calendar");
  return NextResponse.json({ ok: true, year, events });
}
