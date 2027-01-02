import { logServerError } from "@/lib/server-log";
import "server-only";
import { LECTURE_MATERIAL_MIME, lectureMaterialText } from "@/lib/lecture-material";
import {
  kstMonthStartIso,
  LectureBookmarks,
  type LectureBookmarkT,
  type LectureNotes,
  lectureMonthlyMinutesFor,
  TranscriptSegment,
  type TranscriptSegmentT,
} from "@/lib/lecture-recording";
import { getAccountPlan, planLimitsEnforced } from "@/lib/plan-quota";
import { maskPersonalInfo } from "@/lib/sanitize";
import { studentMessage } from "@/lib/student-error";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/types";

type Row = Database["public"]["Tables"]["lecture_recordings"]["Row"];

export const LECTURE_AUDIO_BUCKET = "lecture-audio";
/** Processing longer than this is treated as abandoned (function killed mid-run). */
export const LECTURE_STALE_MS = 8 * 60 * 1000;

export interface LectureRecordingSummary {
  id: string;
  courseId: string | null;
  title: string;
  source: Row["source"];
  recordedAt: string;
  durationSeconds: number;
  status: Row["status"];
  stage: Row["stage"];
  errorMessage: string | null;
  hasServerAudio: boolean;
  headline: string | null;
  /** What the professor said would be on the exam. */
  examPoints: { at: number; point: string; quote: string }[];
}

export interface LectureRecordingView extends LectureRecordingSummary {
  mimeType: string;
  bookmarks: LectureBookmarkT[];
  transcript: TranscriptSegmentT[];
  notes: LectureNotes | null;
  linkedMaterialIds: string[];
  /** The transcript as study material, once questions or chat can use it. */
  materialId: string | null;
}

const SUMMARY_COLUMNS =
  "id, course_id, title, source, recorded_at, duration_seconds, status, stage, error_message, storage_path, audio_deleted_at, processing_started_at, notes";

/** A run that is still alive (not stale). Its reserved minutes must not be released. */
export function isLectureProcessing(row: Pick<Row, "status" | "processing_started_at">): boolean {
  return row.status === "processing" && !isStaleProcessing(row);
}

function isStaleProcessing(row: Pick<Row, "status" | "processing_started_at">): boolean {
  if (row.status !== "processing" || !row.processing_started_at) return false;
  return Date.now() - new Date(row.processing_started_at).getTime() > LECTURE_STALE_MS;
}

function effectiveStatus(row: Pick<Row, "status" | "processing_started_at">): Row["status"] {
  return isStaleProcessing(row) ? "error" : row.status;
}

function headlineOf(notes: Row["notes"]): string | null {
  const summary = (notes as { summary?: unknown } | null)?.summary;
  return Array.isArray(summary) && typeof summary[0] === "string" ? summary[0] : null;
}

function examPointsOf(notes: Row["notes"]): LectureRecordingSummary["examPoints"] {
  const emphasis = (notes as Partial<LectureNotes> | null)?.emphasis;
  if (!Array.isArray(emphasis)) return [];
  return emphasis
    .filter((item) => item.reason === "exam")
    .map(({ at, point, quote }) => ({ at, point, quote }));
}

function toSummary(
  row: Pick<
    Row,
    | "id"
    | "course_id"
    | "title"
    | "source"
    | "recorded_at"
    | "duration_seconds"
    | "status"
    | "stage"
    | "error_message"
    | "storage_path"
    | "audio_deleted_at"
    | "processing_started_at"
    | "notes"
  >,
): LectureRecordingSummary {
  const stale = isStaleProcessing(row);
  return {
    id: row.id,
    courseId: row.course_id,
    title: row.title,
    source: row.source,
    recordedAt: row.recorded_at,
    durationSeconds: row.duration_seconds,
    status: effectiveStatus(row),
    stage: stale ? null : row.stage,
    errorMessage: stale
      ? "정리 작업이 중단됐어요. 다시 시도해 주세요."
      : row.error_message
        ? studentMessage(row.error_message, "녹음을 정리하지 못했어요. 다시 시도해 주세요.")
        : null,
    hasServerAudio: Boolean(row.storage_path) && !row.audio_deleted_at,
    headline: headlineOf(row.notes),
    examPoints: examPointsOf(row.notes),
  };
}

export async function listLectureRecordings(opts: {
  ownerId: string;
  courseId: string;
}): Promise<LectureRecordingSummary[]> {
  const { data, error } = await getAdminSupabase()
    .from("lecture_recordings")
    .select(SUMMARY_COLUMNS)
    .eq("owner_id", opts.ownerId)
    .eq("course_id", opts.courseId)
    .neq("status", "uploading")
    .order("recorded_at", { ascending: false })
    .limit(200);
  if (error) {
    logServerError("[lecture] list query failed", error.message);
    throw new Error("녹음 목록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.", { cause: error });
  }
  return (data ?? []).map(toSummary);
}

export async function getLectureRecording(opts: {
  ownerId: string;
  id: string;
}): Promise<LectureRecordingView | null> {
  const { data, error } = await getAdminSupabase()
    .from("lecture_recordings")
    .select("*")
    .eq("owner_id", opts.ownerId)
    .eq("id", opts.id)
    .maybeSingle();
  if (error) {
    logServerError("[lecture] recording query failed", error.message);
    throw new Error("녹음을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.", { cause: error });
  }
  if (!data) return null;
  const bookmarks = LectureBookmarks.safeParse(data.bookmarks);
  const transcript = TranscriptSegment.array().safeParse(data.transcript ?? []);
  return {
    ...toSummary(data),
    mimeType: data.mime_type,
    bookmarks: bookmarks.success ? bookmarks.data : [],
    transcript: transcript.success ? transcript.data : [],
    notes: (data.notes as LectureNotes | null) ?? null,
    linkedMaterialIds: data.linked_material_ids,
    materialId: data.material_id,
  };
}

/** Raw row for the processing service; always scoped by owner. */
export async function getLectureRow(ownerId: string, id: string): Promise<Row | null> {
  const { data, error } = await getAdminSupabase()
    .from("lecture_recordings")
    .select("*")
    .eq("owner_id", ownerId)
    .eq("id", id)
    .maybeSingle();
  if (error) {
    logServerError("[lecture] recording query failed", error.message);
    throw new Error("녹음을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.", { cause: error });
  }
  return data;
}

/**
 * `claimedAt` scopes a write to the run that claimed the row, so a run that went
 * stale and was taken over (or a deleted row) never overwrites newer state.
 */
export async function updateLectureRow(
  ownerId: string,
  id: string,
  patch: Database["public"]["Tables"]["lecture_recordings"]["Update"],
  claimedAt?: string,
): Promise<void> {
  let query = getAdminSupabase()
    .from("lecture_recordings")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("owner_id", ownerId)
    .eq("id", id);
  if (claimedAt) query = query.eq("processing_started_at", claimedAt);
  const { error } = await query;
  if (error) {
    logServerError("[lecture] status update failed", error.message);
    throw new Error("녹음 상태를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.", { cause: error });
  }
}

/**
 * Claims a recording that already has a transcript for the text step only. The status
 * filter makes concurrent clicks and retries safe: only one request flips
 * uploading/error (or a stale run) to processing. Recordings that need transcription
 * use claimLectureTranscription instead, which also reserves the monthly minutes.
 */
export async function claimLectureForProcessing(
  ownerId: string,
  id: string,
  opts: { allowReady: boolean },
): Promise<string | null> {
  const now = new Date();
  const staleBefore = new Date(now.getTime() - LECTURE_STALE_MS).toISOString();
  const claimable = opts.allowReady ? "uploading,error,ready" : "uploading,error";
  const { data, error } = await getAdminSupabase()
    .from("lecture_recordings")
    .update({
      status: "processing",
      // Text step only: "transcribing" would count the recording as reserved minutes.
      stage: "organizing",
      error_message: null,
      processing_started_at: now.toISOString(),
      updated_at: now.toISOString(),
    })
    .eq("owner_id", ownerId)
    .eq("id", id)
    .or(
      `status.in.(${claimable}),and(status.eq.processing,processing_started_at.lt."${staleBefore}")`,
    )
    .select("id");
  if (error) {
    logServerError("[lecture] processing claim failed", error.message);
    throw new Error("정리 작업을 시작하지 못했어요. 잠시 후 다시 시도해 주세요.", { cause: error });
  }
  return (data ?? []).length === 1 ? now.toISOString() : null;
}

export interface LectureMinutesUsage {
  usedMinutes: number;
  limitMinutes: number;
  remainingMinutes: number;
}

/**
 * Minutes billed for transcription this KST month. Counted in the database
 * (`lecture_seconds_used`, 0065) from `generations` (append-only, survives deleting a
 * recording, includes failed and continued calls) plus recordings being transcribed.
 */
export async function getLectureMinutesUsage(
  ownerId: string,
  now = new Date(),
  /** Leave this recording's own in-flight reservation out (its billed rows still count). */
  excludeRecordingId?: string,
): Promise<LectureMinutesUsage> {
  const { limitMinutes, periodStart } = await lectureMinutesAllowance(ownerId, now);
  const { data, error } = await getAdminSupabase().rpc("lecture_seconds_used", {
    p_owner_id: ownerId,
    p_month_start: periodStart,
    p_stale_before: new Date(now.getTime() - LECTURE_STALE_MS).toISOString(),
    ...(excludeRecordingId ? { p_exclude_recording: excludeRecordingId } : {}),
  });
  if (error) throw new Error("이번 달 받아쓰기 사용량을 확인하지 못했어요.");
  const usedMinutes = Math.ceil((Number(data) || 0) / 60);
  return { usedMinutes, limitMinutes, remainingMinutes: Math.max(0, limitMinutes - usedMinutes) };
}

/** Minutes and the start of the month they count from. A paid month starts on its billing day. */
export async function lectureMinutesAllowance(
  ownerId: string,
  now = new Date(),
): Promise<{ limitMinutes: number; periodStart: string }> {
  if (!planLimitsEnforced())
    return { limitMinutes: lectureMonthlyMinutesFor(), periodStart: kstMonthStartIso(now) };
  const account = await getAccountPlan(ownerId, now);
  return {
    limitMinutes: lectureMonthlyMinutesFor(account.plan),
    periodStart: account.startsAt,
  };
}

export type LectureTranscriptionClaim =
  | { kind: "claimed"; claimedAt: string }
  | { kind: "busy" }
  /** The server was killed three times on this recording; another run would only cost more. */
  | { kind: "stalled" }
  | { kind: "limit"; usage: LectureMinutesUsage };

/**
 * Checks the monthly minutes and claims the recording in one locked database call, so
 * two recordings started together cannot both use the same remaining minutes.
 */
export async function claimLectureTranscription(
  ownerId: string,
  id: string,
  now = new Date(),
): Promise<LectureTranscriptionClaim> {
  const { limitMinutes, periodStart } = await lectureMinutesAllowance(ownerId, now);
  const { data, error } = await getAdminSupabase().rpc("claim_lecture_transcription", {
    p_owner_id: ownerId,
    p_recording_id: id,
    p_month_start: periodStart,
    p_limit_minutes: limitMinutes,
    p_stale_before: new Date(now.getTime() - LECTURE_STALE_MS).toISOString(),
  });
  if (error) {
    logServerError("[lecture] processing claim failed", error.message);
    throw new Error("정리 작업을 시작하지 못했어요. 잠시 후 다시 시도해 주세요.", { cause: error });
  }
  const row = data?.[0];
  if (row?.result === "claimed" && row.claimed_at) {
    // Normalize to the same ISO form the worker compares against.
    return { kind: "claimed", claimedAt: new Date(row.claimed_at).toISOString() };
  }
  if (row?.result === "limit") {
    const usedMinutes = row.used_minutes ?? limitMinutes;
    return {
      kind: "limit",
      usage: {
        usedMinutes,
        limitMinutes,
        remainingMinutes: Math.max(0, limitMinutes - usedMinutes),
      },
    };
  }
  return { kind: row?.result === "stalled" ? "stalled" : "busy" };
}

export async function removeLectureAudio(storagePath: string, ownerId: string): Promise<boolean> {
  if (!storagePath.startsWith(`${ownerId}/`)) return false;
  const { error } = await getAdminSupabase()
    .storage.from(LECTURE_AUDIO_BUCKET)
    .remove([storagePath]);
  if (error) {
    console.error("[lecture-audio] delete failed", { storagePath, error: error.message });
    return false;
  }
  return true;
}

const staleBefore = () => new Date(Date.now() - LECTURE_STALE_MS).toISOString();

/** Deletes server copies past their retention date. Runs on list requests and on a schedule. */
export async function purgeExpiredLectureAudio(ownerId: string): Promise<void> {
  const admin = getAdminSupabase();
  const { data } = await admin
    .from("lecture_recordings")
    .select("id, storage_path")
    .eq("owner_id", ownerId)
    .is("audio_deleted_at", null)
    .not("storage_path", "is", null)
    .lt("audio_expires_at", new Date().toISOString())
    // A recording being transcribed keeps its audio until the run ends or goes stale.
    .or(`status.neq.processing,processing_started_at.lt."${staleBefore()}"`)
    .limit(50);
  for (const row of data ?? []) {
    if (row.storage_path && (await removeLectureAudio(row.storage_path, ownerId))) {
      await updateLectureRow(ownerId, row.id, { audio_deleted_at: new Date().toISOString() });
    }
  }
  // Rows whose upload never finished are invisible in the list; drop them after a day.
  const { data: orphans } = await admin
    .from("lecture_recordings")
    .select("id, storage_path, audio_deleted_at")
    .eq("owner_id", ownerId)
    .eq("status", "uploading")
    .lt("created_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
    .limit(50);
  for (const row of orphans ?? []) {
    const removed =
      !row.storage_path ||
      row.audio_deleted_at ||
      (await removeLectureAudio(row.storage_path, ownerId));
    if (removed) {
      await admin
        .from("lecture_recordings")
        .delete()
        .eq("owner_id", ownerId)
        .eq("id", row.id)
        .eq("status", "uploading");
    }
  }
}

/**
 * Scheduled sweep across all users, so audio of people who never open the lecture list
 * is still deleted on time. Called from the 1-minute worker every 10 minutes.
 */
export async function purgeExpiredLectureAudioForAllOwners(limit = 200): Promise<number> {
  const admin = getAdminSupabase();
  const now = new Date().toISOString();
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const [expired, orphans] = await Promise.all([
    admin
      .from("lecture_recordings")
      .select("owner_id")
      .is("audio_deleted_at", null)
      .not("storage_path", "is", null)
      .lt("audio_expires_at", now)
      .or(`status.neq.processing,processing_started_at.lt."${staleBefore()}"`)
      .limit(limit),
    admin
      .from("lecture_recordings")
      .select("owner_id")
      .eq("status", "uploading")
      .lt("created_at", dayAgo)
      .limit(limit),
  ]);
  if (expired.error || orphans.error) {
    console.error("[lecture-audio] sweep lookup failed");
    return 0;
  }
  const owners = new Set([...(expired.data ?? []), ...(orphans.data ?? [])].map((r) => r.owner_id));
  for (const ownerId of owners) {
    await purgeExpiredLectureAudio(ownerId).catch(() =>
      console.error("[lecture-audio] sweep failed"),
    );
  }
  return owners.size;
}

export async function listCourseMaterialsForLecture(ownerId: string, courseId: string) {
  const { data, error } = await getAdminSupabase()
    .from("materials")
    .select("id, title, full_text, page_count, type, uploaded_at")
    .eq("owner_id", ownerId)
    .eq("course_id", courseId)
    .in("type", ["lecture", "syllabus", "notice"])
    // Another class's transcript is not a slide to cite.
    .or(`mime_type.is.null,mime_type.neq."${LECTURE_MATERIAL_MIME}"`)
    .order("uploaded_at", { ascending: false })
    .limit(40);
  if (error) {
    logServerError("[lecture] materials query failed", error.message);
    throw new Error("강의자료를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.", { cause: error });
  }
  return data ?? [];
}

/**
 * Keeps one `materials` row holding this lecture's transcript, and returns its id.
 * Null when there is no transcript yet. Safe to call again: it refreshes the same row.
 */
export async function syncLectureMaterial(ownerId: string, id: string): Promise<string | null> {
  const row = await getLectureRow(ownerId, id);
  const transcript = TranscriptSegment.array().safeParse(row?.transcript);
  if (!row || !transcript.success || !transcript.data.length) return null;
  const admin = getAdminSupabase();
  const { fullText, pageCount } = lectureMaterialText(transcript.data);
  const terms = (row.notes as LectureNotes | null)?.keyConcepts?.map((concept) => concept.term);
  const content = {
    title: row.title,
    full_text: maskPersonalInfo(fullText),
    page_count: pageCount,
    // The lecture page is the summary. This marker only tells lists there is one to read.
    summary_payload: { lectureId: row.id },
    summary_keywords: terms?.length ? terms : null,
  };
  if (row.material_id) {
    const { data, error } = await admin
      .from("materials")
      .update(content)
      .eq("id", row.material_id)
      .eq("owner_id", ownerId)
      .select("id");
    if (error) throw error;
    if (data.length) return row.material_id;
  }
  const { data: created, error } = await admin
    .from("materials")
    .insert({
      ...content,
      owner_id: ownerId,
      course_id: row.course_id,
      type: "lecture",
      mime_type: LECTURE_MATERIAL_MIME,
      uploaded_at: row.recorded_at,
    })
    .select("id")
    .single();
  if (error) throw error;
  // Two requests can get here together; the first link wins and the other copy goes.
  const { data: linked, error: linkError } = await admin
    .from("lecture_recordings")
    .update({ material_id: created.id })
    .eq("owner_id", ownerId)
    .eq("id", id)
    .is("material_id", null)
    .select("id");
  if (!linkError && linked.length) return created.id;
  await deleteLectureMaterial(ownerId, created.id);
  if (linkError) throw linkError;
  return (await getLectureRow(ownerId, id))?.material_id ?? null;
}

/**
 * A recording whose course is gone is reached only through its copy in 과목 미분류, so one that
 * lost its copy first (deleted by the student, then the course) gets it back.
 */
export async function restoreLectureCopies(ownerId: string): Promise<void> {
  const { data } = await getAdminSupabase()
    .from("lecture_recordings")
    .select("id")
    .eq("owner_id", ownerId)
    .is("course_id", null)
    .is("material_id", null)
    .not("transcript", "is", null)
    .limit(20);
  await Promise.all(
    (data ?? []).map((row) =>
      syncLectureMaterial(ownerId, row.id).catch((e) =>
        logServerError("[lecture] copy restore failed", e),
      ),
    ),
  );
}

/** Deletes a recording and its transcript copy together, unless a run holds it. */
export async function deleteLectureRecording(
  ownerId: string,
  id: string,
): Promise<{
  result: "deleted" | "missing" | "busy";
  /** A transcription the platform killed, whose cost may still have to be logged. */
  killedRun: { durationSeconds: number; startedAt: string | null } | null;
}> {
  const { data, error } = await getAdminSupabase().rpc("delete_lecture_recording", {
    p_owner_id: ownerId,
    p_recording_id: id,
    p_stale_before: staleBefore(),
  });
  if (error) throw error;
  const row = data[0];
  return {
    result: row.result,
    killedRun: row.was_transcribing
      ? { durationSeconds: row.duration_seconds ?? 0, startedAt: row.processing_started_at }
      : null,
  };
}

/** Removes the transcript copy with its AI chats. Questions made from it stay. */
async function deleteLectureMaterial(ownerId: string, materialId: string): Promise<void> {
  const { error } = await getAdminSupabase()
    .from("materials")
    .delete()
    .eq("id", materialId)
    .eq("owner_id", ownerId)
    .eq("mime_type", LECTURE_MATERIAL_MIME);
  if (error) throw error;
}

/** The lecture a transcript material belongs to, with what is needed to find a moment in it. */
export async function findLectureByMaterial(
  ownerId: string,
  materialId: string,
): Promise<{ id: string; courseId: string | null; transcript: TranscriptSegmentT[] } | null> {
  const { data, error } = await getAdminSupabase()
    .from("lecture_recordings")
    .select("id, course_id, transcript")
    .eq("owner_id", ownerId)
    .eq("material_id", materialId)
    .maybeSingle();
  if (error || !data) return null;
  const transcript = TranscriptSegment.array().safeParse(data.transcript ?? []);
  return {
    id: data.id,
    courseId: data.course_id,
    transcript: transcript.success ? transcript.data : [],
  };
}

/** Whether questions on this material came from a class rather than a file. */
export async function isLectureMaterial(
  ownerId: string,
  materialId: string | null,
): Promise<boolean> {
  if (!materialId) return false;
  const { data } = await getAdminSupabase()
    .from("materials")
    .select("mime_type")
    .eq("id", materialId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  return data?.mime_type === LECTURE_MATERIAL_MIME;
}
