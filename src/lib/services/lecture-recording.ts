import { z } from "zod";
import { logServerError } from "@/lib/server-log";
import "server-only";
import { APICallError } from "ai";
import {
  estimateAudioCost,
  estimateCost,
  type GenerateUsage,
  generate,
  generateWithAudio,
  getAudioModelIdFor,
  getModelVendor,
  isSpeechToTextModel,
  transcribeAudioFile,
} from "@/lib/claude";
import { logGenerationUsage } from "@/lib/data/generation-log";
import {
  getLectureMinutesUsage,
  getLectureRow,
  LECTURE_AUDIO_BUCKET,
  listCourseMaterialsForLecture,
  removeLectureAudio,
  syncLectureMaterial,
  updateLectureRow,
} from "@/lib/data/lecture-recordings";
import {
  deleteGeminiFile,
  type GeminiFile,
  measureGeminiAudioSeconds,
  uploadGeminiFile,
} from "@/lib/gemini-files";
import { kstDateKey, weekdayOfDateKey } from "@/lib/kst";
import {
  audioInputTokens,
  fallbackLectureNotes,
  findEmphasisCandidates,
  formatClock,
  geminiAudioMime,
  groundLectureNotes,
  LECTURE_TRANSCRIBE_MAX_SECONDS,
  LectureBookmarks,
  type LectureBookmarkT,
  type LectureNotes,
  LectureNotesModel,
  type LinkedMaterialView,
  type MaterialCandidate,
  materialsToPrompt,
  mergeLectureNotes,
  mergeTranscripts,
  NOTES_FAILED_MESSAGE,
  NOTES_PARTIAL_MESSAGE,
  parseTranscriptLines,
  rankMaterialsForLecture,
  readAudioRetentionDays,
  readLectureNotes,
  splitMaterialPages,
  splitTranscript,
  stripSectionTags,
  TranscriptSegment,
  type TranscriptSegmentT,
  transcribeWindows,
  transcriptToPrompt,
} from "@/lib/lecture-recording";
import {
  AiCallsDisabledError,
  ProviderBillingError,
  ProviderCooldownError,
} from "@/lib/llm-efficiency";
import { loadStandalonePrompt } from "@/lib/prompts";
import { parseModelJson } from "@/lib/schemas";
import { textToEvenSegments, wordsToSegments } from "@/lib/stt-segments";
import { studentMessage } from "@/lib/student-error";
import { getAdminSupabase } from "@/lib/supabase/admin";

const WEEKDAYS = "일월화수목금토";

type Logged = { costUsd: number };

async function logGeneration(opts: {
  ownerId: string;
  tool: "lecture-transcribe" | "lecture-notes";
  modelId: string;
  usage: GenerateUsage;
  costUsd: number;
  status: "ok" | "error";
  payload: Record<string, unknown>;
  errorMessage?: string;
  createdAt?: string;
}): Promise<Logged> {
  const row = {
    owner_id: opts.ownerId,
    tool: opts.tool,
    model_id: opts.modelId,
    model_provider: getModelVendor(opts.modelId),
    status: opts.status,
    input_tokens: opts.usage.inputTokens,
    output_tokens: opts.usage.outputTokens,
    cache_read_tokens: opts.usage.cacheReadTokens,
    cache_creation_tokens: opts.usage.cacheCreationTokens,
    cost_usd: opts.costUsd,
    error_message: opts.errorMessage?.slice(0, 500) ?? null,
    payload: opts.payload,
    ...(opts.createdAt ? { created_at: opts.createdAt } : {}),
  };
  // The monthly minutes are counted from this row, so a fallback row keeps what they read.
  await logGenerationUsage(row, { keepPayloadKeys: ["billedSeconds", "recordingId"] });
  return { costUsd: opts.costUsd };
}

function userMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (/abort|timeout/i.test(message)) return "처리 시간이 너무 오래 걸렸어요. 다시 시도해 주세요.";
  return studentMessage(error, "녹음을 정리하지 못했어요. 잠시 후 다시 시도해 주세요.");
}

/**
 * A run the platform killed mid-transcription never logged its cost, but Google may have
 * billed it. Logged when the run is replaced (its minutes move to the new run) or when the
 * recording is deleted (`keepMinutes`, so deleting does not give the minutes back).
 * A run that logged its bill before it was killed is left alone.
 */
export async function logKilledTranscription(opts: {
  ownerId: string;
  recordingId: string;
  durationSeconds: number;
  keepMinutes: boolean;
  /** When the run began: finds its own bill, and keeps its minutes in the month they were used. */
  startedAt?: string | null;
}): Promise<void> {
  if (opts.startedAt) {
    const { data } = await getAdminSupabase()
      .from("generations")
      .select("id")
      .eq("owner_id", opts.ownerId)
      .eq("tool", "lecture-transcribe")
      .eq("payload->>recordingId", opts.recordingId)
      .gt("payload->billedSeconds", 0)
      .gte("created_at", opts.startedAt)
      .limit(1);
    if (data?.length) return;
  }
  const modelId = getAudioModelIdFor("lecture-transcribe");
  const audioTokens = audioInputTokens(opts.durationSeconds);
  const usage = {
    inputTokens: audioTokens,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheCreationTokens: 0,
  };
  await logGeneration({
    ownerId: opts.ownerId,
    tool: "lecture-transcribe",
    modelId,
    usage,
    costUsd: estimateAudioCost(usage, modelId, audioTokens),
    status: "error",
    payload: {
      recordingId: opts.recordingId,
      billedSeconds: opts.keepMinutes ? Math.ceil(opts.durationSeconds) : 0,
      assumedBilled: true,
    },
    errorMessage: "function killed while transcribing",
    createdAt: opts.startedAt ?? undefined,
  });
}

/** Transcribes with Gemini; each window bills the whole file, so windows are rare (>90 min). */
/**
 * The provider refused the call before processing any audio (4xx, our own cooldown or
 * kill switch, a billing block), so nothing was billed and no minutes are used.
 */
export function rejectedBeforeBilling(error: unknown): boolean {
  if (
    error instanceof AiCallsDisabledError ||
    error instanceof ProviderCooldownError ||
    error instanceof ProviderBillingError
  ) {
    return true;
  }
  if (APICallError.isInstance(error)) {
    return (
      typeof error.statusCode === "number" && error.statusCode >= 400 && error.statusCode < 500
    );
  }
  // The STT client builds its own message with the HTTP status.
  return error instanceof Error && /HTTP 4\d\d/.test(error.message);
}

async function transcribeWithGemini(opts: {
  ownerId: string;
  recordingId: string;
  storagePath: string;
  mimeType: string;
  durationSeconds: number;
  signal: AbortSignal;
}): Promise<{ segments: TranscriptSegmentT[]; costUsd: number; cutShort?: boolean }> {
  const { data, error } = await getAdminSupabase()
    .storage.from(LECTURE_AUDIO_BUCKET)
    .download(opts.storagePath);
  if (error || !data) throw new Error("서버에 올라간 녹음 파일을 찾지 못했어요. 다시 올려 주세요.");
  const bytes = new Uint8Array(await data.arrayBuffer());
  const mediaType = geminiAudioMime(opts.mimeType);

  let file: GeminiFile | null = null;
  try {
    file = await uploadGeminiFile({
      bytes,
      mimeType: mediaType,
      displayName: `lecture-${opts.recordingId}`,
      signal: opts.signal,
    });
    // Hard stop before any paid call: the real length must fit the per-file cap.
    const measured = await measureGeminiAudioSeconds({
      fileUri: file.uri,
      mimeType: mediaType,
      signal: opts.signal,
    });
    // Fail closed: without a measured length nothing paid runs.
    if (measured === null) {
      throw new Error("녹음 길이를 확인하지 못해 받아쓰기를 멈췄어요. 잠시 뒤 다시 시도해 주세요.");
    }
    if (measured > LECTURE_TRANSCRIBE_MAX_SECONDS + 5) {
      throw new Error(
        "녹음이 1시간을 넘어서 받아쓰기를 멈췄어요. 1시간 이하로 나눠서 올려 주세요.",
      );
    }
    // The monthly minutes were reserved from the declared length; a longer real file is refused.
    if (measured > opts.durationSeconds + 5) {
      throw new Error("녹음 길이가 올릴 때 확인한 길이와 달라요. 파일을 다시 올려 주세요.");
    }
    if (isSpeechToTextModel(getAudioModelIdFor("lecture-transcribe"))) {
      return await transcribeWithSttModel({ ...opts, fileUri: file.uri, mediaType });
    }
    const rulePrompt = loadStandalonePrompt("lecture-transcribe");
    const windows = transcribeWindows(opts.durationSeconds);
    const parts: TranscriptSegmentT[][] = [];
    let costUsd = 0;
    let continuations = 0;
    let cutShort = false;
    // Sequential: a failure stops before paying for the next full-file pass.
    for (let w = 0; w < windows.length; w += 1) {
      const window = windows[w];
      const whole = windows.length === 1 && window.start === 0;
      const range = whole
        ? "녹음 전체를 받아쓰세요."
        : `녹음 중 ${formatClock(window.start)}부터 ${formatClock(window.end)}까지만 받아쓰세요. 시각은 녹음 맨 처음 기준 절대 시각으로 적으세요.`;
      let result: Awaited<ReturnType<typeof generateWithAudio>>;
      try {
        result = await generateWithAudio({
          tool: "lecture-transcribe",
          rulePrompt,
          fileUri: file.uri,
          mediaType,
          userText: range,
          maxTokens: 32_000,
          timeoutMs: 200_000,
          abortSignal: opts.signal,
        });
      } catch (error) {
        // As on the STT path: a timeout or late failure may already be billed, so the
        // attempt counts against the month and a retry cannot run up free cost.
        if (!rejectedBeforeBilling(error)) {
          const modelId = getAudioModelIdFor("lecture-transcribe");
          const audioTokens = audioInputTokens(opts.durationSeconds);
          const usage = {
            inputTokens: audioTokens,
            outputTokens: 0,
            cacheReadTokens: 0,
            cacheCreationTokens: 0,
          };
          await logGeneration({
            ownerId: opts.ownerId,
            tool: "lecture-transcribe",
            modelId,
            usage,
            costUsd: estimateAudioCost(usage, modelId, audioTokens),
            status: "error",
            payload: {
              recordingId: opts.recordingId,
              window,
              billedSeconds: Math.ceil(audioTokens / 32),
              assumedBilled: true,
            },
            errorMessage: error instanceof Error ? error.message : String(error),
          });
        }
        throw error;
      }
      // Bill from what Gemini actually counted, not the length the client declared.
      const audioTokens = Math.max(
        result.usage.inputTokens,
        audioInputTokens(opts.durationSeconds),
      );
      const cost = estimateAudioCost(result.usage, result.modelId, audioTokens);
      costUsd += cost;
      const segments = parseTranscriptLines(result.text, window);
      await logGeneration({
        ownerId: opts.ownerId,
        tool: "lecture-transcribe",
        modelId: result.modelId,
        usage: result.usage,
        costUsd: cost,
        status: segments.length ? "ok" : "error",
        payload: {
          recordingId: opts.recordingId,
          window,
          billedSeconds: Math.ceil(audioTokens / 32),
          segments: segments.length,
          truncated: result.finishReason === "length",
        },
      });
      parts.push(segments);
      // Output cap reached: continue from the last line instead of losing the tail.
      const last = segments.at(-1)?.start ?? window.start;
      if (
        result.finishReason === "length" &&
        continuations < 2 &&
        last > window.start &&
        last < window.end - 60 &&
        // Each pass resends the whole file, but only one pass was reserved at the claim.
        (await canAffordAnotherPass(opts.ownerId, opts.recordingId, opts.durationSeconds))
      ) {
        continuations += 1;
        windows.splice(w + 1, 0, { start: last + 1, end: window.end });
      } else if (result.finishReason === "length" && last < window.end - 60) {
        // The tail of this window was not transcribed (cap, or no minutes for another pass).
        cutShort = true;
      }
    }
    return { segments: mergeTranscripts(parts), costUsd, cutShort };
  } finally {
    if (file) await deleteGeminiFile(file.name);
  }
}

/**
 * Another full-file pass fits this month's minutes. Counts billed rows (this recording's
 * finished passes included) and other recordings in flight, not this one's reservation.
 */
async function canAffordAnotherPass(
  ownerId: string,
  recordingId: string,
  durationSeconds: number,
): Promise<boolean> {
  try {
    const usage = await getLectureMinutesUsage(ownerId, new Date(), recordingId);
    return Math.ceil(durationSeconds / 60) <= usage.remainingMinutes;
  } catch {
    return false;
  }
}

/** Gemini Transcribe 1 returns timed words for the whole file in one request (≤8 hours). */
async function transcribeWithSttModel(opts: {
  ownerId: string;
  recordingId: string;
  durationSeconds: number;
  fileUri: string;
  mediaType: string;
  signal: AbortSignal;
}): Promise<{ segments: TranscriptSegmentT[]; costUsd: number }> {
  let result: Awaited<ReturnType<typeof transcribeAudioFile>>;
  try {
    result = await transcribeAudioFile({
      fileUri: opts.fileUri,
      mediaType: opts.mediaType,
      abortSignal: opts.signal,
    });
  } catch (error) {
    // A 4xx (or our own cooldown) means nothing was processed, so nothing was billed.
    if (rejectedBeforeBilling(error)) throw error;
    // Google may already have billed a request that timed out or failed afterwards, so the
    // attempt still counts against the monthly minutes; retries cannot run up free cost.
    const modelId = getAudioModelIdFor("lecture-transcribe");
    const audioTokens = Math.ceil(opts.durationSeconds) * 25;
    const usage = {
      inputTokens: audioTokens,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheCreationTokens: 0,
    };
    await logGeneration({
      ownerId: opts.ownerId,
      tool: "lecture-transcribe",
      modelId,
      usage,
      costUsd: estimateAudioCost(usage, modelId, audioTokens),
      status: "error",
      payload: {
        recordingId: opts.recordingId,
        engine: "stt",
        billedSeconds: Math.ceil(opts.durationSeconds),
        assumedBilled: true,
      },
      errorMessage: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
  // Bill what Google counted (about 25 audio tokens per second), never less than declared.
  const audioTokens = Math.max(
    result.usage.inputTokens - result.usage.cacheReadTokens,
    Math.ceil(opts.durationSeconds) * 25,
  );
  const costUsd = estimateAudioCost(result.usage, result.modelId, audioTokens);
  // The real length was measured against the cap before this call, so no trimming here.
  const segments = result.words.length
    ? wordsToSegments(result.words, opts.durationSeconds)
    : textToEvenSegments(result.text, opts.durationSeconds);
  await logGeneration({
    ownerId: opts.ownerId,
    tool: "lecture-transcribe",
    modelId: result.modelId,
    usage: result.usage,
    costUsd,
    status: segments.length ? "ok" : "error",
    payload: {
      recordingId: opts.recordingId,
      engine: "stt",
      billedSeconds: Math.ceil(audioTokens / 25),
      segments: segments.length,
      timedWords: result.words.length,
      finishReason: result.finishReason,
    },
  });
  return { segments, costUsd };
}

export async function organizeLectureNotes(opts: {
  ownerId: string;
  recordingId: string;
  courseId: string | null;
  title: string;
  durationSeconds: number;
  recordedAt: string;
  segments: TranscriptSegmentT[];
  bookmarks: LectureBookmarkT[];
  linkedMaterialIds: string[];
  signal: AbortSignal;
}): Promise<{
  notes: LectureNotes;
  costUsd: number;
  materialIds: string[];
  failed: boolean;
  /** Some parts of a long transcript could not be organized. */
  partial: boolean;
}> {
  const parts = splitTranscript(opts.segments);
  const rows = opts.courseId
    ? await listCourseMaterialsForLecture(opts.ownerId, opts.courseId)
    : [];
  const candidates: MaterialCandidate[] = rows.map((row) => ({
    id: row.id,
    title: row.title,
    fullText: row.full_text,
    uploadedAt: row.uploaded_at,
  }));
  const chosen = opts.linkedMaterialIds.length
    ? candidates.filter((m) => opts.linkedMaterialIds.includes(m.id))
    : rankMaterialsForLecture(
        parts.map((part) => transcriptToPrompt(part)).join("\n"),
        candidates,
        3,
      );
  const materials: LinkedMaterialView[] = chosen.map((material, i) => ({
    key: `M${i + 1}`,
    id: material.id,
    title: material.title,
    pageCount: Math.max(
      1,
      rows.find((r) => r.id === material.id)?.page_count ?? 0,
      ...splitMaterialPages(material.fullText).map((p) => p.page),
    ),
  }));

  const recordedDay = kstDateKey(opts.recordedAt);
  /** One set of notes, or one for each half. They are merged once, at the end. */
  type PartResult = { notes: LectureNotes[]; costUsd: number; complete: boolean };
  const organizePart = async (
    segments: TranscriptSegmentT[],
    { from, until, split }: { from: number; until: number; split: boolean },
  ): Promise<PartResult> => {
    const whole = segments.length === opts.segments.length;
    const hints = findEmphasisCandidates(
      segments,
      opts.bookmarks.filter((mark) => mark.at >= from && mark.at < until),
    )
      .map(
        (c) =>
          `[${formatClock(c.at)}] ${c.source === "bookmark" ? "학생 표시" : "강조 후보"}${c.note ? ` (메모: ${stripSectionTags(c.note)})` : ""}: ${stripSectionTags(c.quote)}`,
      )
      .join("\n");
    try {
      const result = await generate({
        tool: "lecture-notes",
        rulePrompt: loadStandalonePrompt("lecture-notes"),
        dynamicContext: [
          `강의 제목: ${opts.title}`,
          `녹음한 날: ${recordedDay} (${WEEKDAYS[weekdayOfDateKey(recordedDay)]}요일)`,
          `녹음 길이: ${formatClock(opts.durationSeconds)} (${Math.ceil(opts.durationSeconds)}초)`,
          ...(whole
            ? []
            : [
                `긴 강의라 나눴고, 이 글은 ${formatClock(segments[0].start)}부터의 부분이다. 이 부분에 나온 내용만 정리하고, 시각은 적힌 그대로 쓴다.`,
              ]),
        ].join("\n"),
        userInput: [
          `<transcript>\n${transcriptToPrompt(segments)}\n</transcript>`,
          `<materials>\n${materialsToPrompt(chosen)}\n</materials>`,
          `<emphasis_hints>\n${hints || "(없음)"}\n</emphasis_hints>`,
        ].join("\n\n"),
        responseSchema: LectureNotesModel,
        maxTokens: 12_000,
        // Thinking counts against maxTokens: at medium effort an 85-minute class ran out of room.
        effort: "low",
        temperature: 0.2,
        timeoutMs: 120_000,
        abortSignal: opts.signal,
      });
      const costUsd = estimateCost(result.usage, result.modelId);
      let notes: LectureNotes | null = null;
      try {
        notes = groundLectureNotes(readLectureNotes(parseModelJson(z.unknown(), result.text)), {
          segments: opts.segments,
          durationSeconds: opts.durationSeconds,
          recordedAt: opts.recordedAt,
          materials,
        });
      } catch {
        // An unreadable answer was still paid for, so it is logged below as an error.
      }
      await logGeneration({
        ownerId: opts.ownerId,
        tool: "lecture-notes",
        modelId: result.modelId,
        usage: result.usage,
        costUsd,
        status: notes ? "ok" : "error",
        payload: {
          recordingId: opts.recordingId,
          materials: materials.length,
          dropped: notes?.droppedItems ?? 0,
          finishReason: result.finishReason,
          ...(whole ? {} : { from: segments[0].start, parts: parts.length }),
        },
      });
      if (notes || result.finishReason !== "length" || !split || segments.length < 2) {
        return { notes: notes ? [notes] : [], costUsd, complete: notes !== null };
      }
      // The answer did not fit, so ask for the two halves instead of losing the notes.
      const half = Math.ceil(segments.length / 2);
      const middle = segments[half].start;
      const halves = await Promise.all([
        organizePart(segments.slice(0, half), { from, until: middle, split: false }),
        organizePart(segments.slice(half), { from: middle, until, split: false }),
      ]);
      return {
        notes: halves.flatMap((item) => item.notes),
        costUsd: costUsd + halves[0].costUsd + halves[1].costUsd,
        complete: halves.every((item) => item.complete),
      };
    } catch (error) {
      logServerError("[lecture] organize failed", error);
      return { notes: [], costUsd: 0, complete: false };
    }
  };

  const results = await Promise.all(
    parts.map((segments, index) =>
      organizePart(segments, {
        from: index === 0 ? 0 : segments[0].start,
        until: parts[index + 1]?.[0].start ?? Number.POSITIVE_INFINITY,
        split: true,
      }),
    ),
  );
  const organized = results.flatMap((result) => result.notes);
  return {
    notes: organized.length
      ? mergeLectureNotes(organized)
      : { ...fallbackLectureNotes(opts.segments, opts.bookmarks), materials },
    costUsd: results.reduce((sum, result) => sum + result.costUsd, 0),
    materialIds: materials.map((m) => m.id),
    failed: organized.length === 0,
    partial: organized.length > 0 && results.some((result) => !result.complete),
  };
}

/**
 * Runs after the route has claimed the recording (status=processing, claimedAt).
 * Every write is scoped to that claim. A recording that already has a transcript
 * (live transcript saved at creation, or a re-run) skips paid transcription.
 */
/** Returns true when notes were made; false lets the caller give the plan allowance back. */
export async function processLectureRecording(opts: {
  ownerId: string;
  recordingId: string;
  claimedAt: string;
}): Promise<boolean> {
  const signal = AbortSignal.timeout(285_000);
  const { ownerId, recordingId, claimedAt } = opts;
  const save = (patch: Parameters<typeof updateLectureRow>[2]) =>
    updateLectureRow(ownerId, recordingId, patch, claimedAt);
  let costUsd = 0;
  let audioExpiresAt: string | null = null;
  let audioDeleted = true;
  let cutShort = false;

  try {
    const row = await getLectureRow(ownerId, recordingId);
    // Compare as instants: PostgREST returns "+00:00", the claim is an ISO "Z" string.
    if (!row?.processing_started_at) return false;
    if (Date.parse(row.processing_started_at) !== Date.parse(claimedAt)) return false;
    costUsd = Number(row.cost_usd) || 0;
    audioExpiresAt = row.audio_expires_at;
    audioDeleted = Boolean(row.audio_deleted_at);
    const bookmarks = LectureBookmarks.safeParse(row.bookmarks);
    const existing = TranscriptSegment.array().safeParse(row.transcript);
    let segments: TranscriptSegmentT[] =
      existing.success && existing.data.length ? existing.data : [];
    let source = row.transcript_source;
    if (!segments.length) {
      if (!row.storage_path || row.audio_deleted_at) {
        throw new Error("서버에 녹음 파일이 없어요. 녹음 파일을 다시 올려 주세요.");
      }
      const transcribed = await transcribeWithGemini({
        ownerId,
        recordingId,
        storagePath: row.storage_path,
        mimeType: row.mime_type,
        durationSeconds: row.duration_seconds,
        signal,
      });
      segments = transcribed.segments;
      cutShort = Boolean(transcribed.cutShort);
      source = "gemini";
      costUsd += transcribed.costUsd;
      if (!segments.length) throw new Error("녹음에서 말소리를 알아듣지 못했어요.");
      await save({
        transcript: segments,
        transcript_source: source,
        stage: "organizing",
        cost_usd: costUsd,
      });
    } else {
      await save({ stage: "organizing" });
    }

    // Transcript saved: the server copy is no longer needed under the default policy.
    await applyAudioRetention(
      ownerId,
      recordingId,
      row.storage_path,
      row.audio_deleted_at,
      claimedAt,
    );

    const organized = await organizeLectureNotes({
      ownerId,
      recordingId,
      courseId: row.course_id,
      title: row.title,
      durationSeconds: row.duration_seconds,
      recordedAt: row.recorded_at,
      segments,
      bookmarks: bookmarks.success ? bookmarks.data : [],
      linkedMaterialIds: row.linked_material_ids,
      signal,
    });
    await save({
      status: "ready",
      stage: null,
      notes: organized.notes as unknown as Record<string, never>,
      linked_material_ids: organized.materialIds,
      cost_usd: costUsd + organized.costUsd,
      error_message: organized.failed
        ? NOTES_FAILED_MESSAGE
        : organized.partial
          ? NOTES_PARTIAL_MESSAGE
          : cutShort
            ? "녹음 뒷부분 일부가 받아쓰기에서 빠졌을 수 있어요. 필요하면 나눠서 다시 올려 주세요."
            : null,
    });
    // Questions and AI chat work on a material; the page makes it later if this fails.
    await syncLectureMaterial(ownerId, recordingId).catch((e) =>
      logServerError("[lecture] study material failed", e),
    );
    return !organized.failed && !organized.partial;
  } catch (error) {
    logServerError("[lecture] processing failed", error);
    await save({
      status: "error",
      stage: null,
      error_message: userMessage(error),
      cost_usd: costUsd,
      // Keep a failed upload for one day so a retry does not need a re-upload.
      audio_expires_at: audioDeleted
        ? audioExpiresAt
        : new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    }).catch((e) => console.error("[lecture] failed to record error", e));
    return false;
  }
}

async function applyAudioRetention(
  ownerId: string,
  id: string,
  storagePath: string | null,
  deletedAt: string | null,
  claimedAt: string,
): Promise<void> {
  if (!storagePath || deletedAt) return;
  const days = readAudioRetentionDays();
  if (days === 0) {
    if (await removeLectureAudio(storagePath, ownerId)) {
      await updateLectureRow(
        ownerId,
        id,
        { audio_deleted_at: new Date().toISOString() },
        claimedAt,
      );
    }
    return;
  }
  await updateLectureRow(
    ownerId,
    id,
    { audio_expires_at: new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString() },
    claimedAt,
  );
}
