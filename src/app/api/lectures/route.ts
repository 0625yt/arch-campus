import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getOwnerId, UnauthorizedError } from "@/lib/auth";
import { LECTURE_AUDIO_BUCKET, lectureMinutesAllowance } from "@/lib/data/lecture-recordings";
import {
  audioExtension,
  LECTURE_MAX_BYTES,
  LECTURE_MAX_SECONDS,
  LECTURE_TITLE_MAX,
  LectureBookmarks,
  normalizeAudioMime,
  normalizeUploadedTranscript,
  TRANSCRIPT_FILE_MAX_BYTES,
  TranscriptSegment,
  validateLectureUpload,
} from "@/lib/lecture-recording";
import { guardRateLimit } from "@/lib/ratelimit";
import { maskPersonalInfo } from "@/lib/sanitize";
import { assertStorageQuota, StorageQuotaError } from "@/lib/storage-quota";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";

/** Stored as the row's mime type for transcript-only lectures (no audio file anywhere). */
const TRANSCRIPT_MIME = "text/plain";

const Body = z
  .object({
    courseId: z.string().uuid(),
    title: z.string().trim().min(1).max(LECTURE_TITLE_MAX),
    source: z.enum(["record", "upload"]),
    filename: z.string().max(300).default(""),
    mimeType: z.string().max(120),
    sizeBytes: z.number().int().positive().max(LECTURE_MAX_BYTES),
    durationSeconds: z.number().positive().max(LECTURE_MAX_SECONDS),
    recordedAt: z.string().datetime().optional(),
    bookmarks: LectureBookmarks.default([]),
    /** false when only the free in-browser transcript will be used. */
    uploadAudio: z.boolean().default(true),
    /** Free in-browser transcript; required when the audio is not uploaded. */
    liveTranscript: z.array(TranscriptSegment).max(5000).optional(),
    /** A transcript file (txt·srt·vtt) the student exported; no audio, no transcription cost. */
    transcriptFile: z.boolean().default(false),
    consent: z.literal(true),
  })
  .strict();

/**
 * Creates a recording row and, when audio goes to the server, a signed upload URL.
 * The browser PUTs the file straight to Storage (Vercel caps request bodies at 4.5MB).
 * Guards: session owner, course ownership, owner-prefixed storage path.
 */
export async function POST(req: Request) {
  let ownerId: string;
  try {
    ownerId = await getOwnerId();
  } catch (e) {
    if (e instanceof UnauthorizedError) {
      return NextResponse.json({ ok: false, error: e.message }, { status: 401 });
    }
    throw e;
  }
  const blocked = await guardRateLimit("upload", ownerId);
  if (blocked) return blocked;

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "요청 형식이 올바르지 않아요. 녹음 동의가 필요해요." },
      { status: 400 },
    );
  }
  const body = parsed.data;
  if (body.transcriptFile && body.uploadAudio) {
    return NextResponse.json({ ok: false, error: "요청 형식이 올바르지 않아요." }, { status: 400 });
  }
  const mime = body.transcriptFile
    ? TRANSCRIPT_MIME
    : normalizeAudioMime(body.mimeType, body.filename);
  const invalid = body.transcriptFile
    ? body.sizeBytes > TRANSCRIPT_FILE_MAX_BYTES
      ? "받아쓴 글 파일이 너무 커요. 2MB 이하로 올려 주세요."
      : null
    : validateLectureUpload({
        mime,
        sizeBytes: body.sizeBytes,
        durationSeconds: body.durationSeconds,
        source: body.source,
        uploadAudio: body.uploadAudio,
      });
  if (invalid || !mime) return NextResponse.json({ ok: false, error: invalid }, { status: 422 });
  // Transcript text is masked on the server (across segment boundaries) before it is stored
  // or sent to a model, then re-validated against the stored schema.
  const live = body.uploadAudio
    ? []
    : normalizeUploadedTranscript(body.liveTranscript ?? [], maskPersonalInfo);
  if (live === null) {
    return NextResponse.json(
      { ok: false, error: "받아쓴 글이 너무 길어요. 강의를 나눠서 올려 주세요." },
      { status: 413 },
    );
  }
  if (!body.uploadAudio && live.length === 0) {
    return NextResponse.json(
      {
        ok: false,
        error: body.transcriptFile
          ? "파일에서 받아쓴 글을 찾지 못했어요."
          : "실시간 받아쓰기 내용이 없어요. 정확한 받아쓰기로 진행해 주세요.",
      },
      { status: 422 },
    );
  }

  const admin = getAdminSupabase();
  const { data: course } = await admin
    .from("courses")
    .select("id")
    .eq("id", body.courseId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (!course)
    return NextResponse.json({ ok: false, error: "과목을 찾지 못했어요." }, { status: 404 });

  if (body.uploadAudio) {
    // No server minutes on this plan: do not take the file only to refuse it at processing.
    if ((await lectureMinutesAllowance(ownerId)).limitMinutes === 0) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "지금 요금제에는 녹음 파일 받아쓰기가 없어요. 받아쓴 글(txt)을 올리면 정리해 드려요.",
        },
        { status: 403 },
      );
    }
    try {
      await assertStorageQuota(ownerId, body.sizeBytes);
    } catch (e) {
      if (e instanceof StorageQuotaError) {
        return NextResponse.json({ ok: false, error: e.message }, { status: e.status });
      }
      throw e;
    }
  }

  const id = randomUUID();
  const storagePath = body.uploadAudio ? `${ownerId}/${id}.${audioExtension(mime)}` : null;
  let upload: { signedUrl: string; token: string; path: string } | null = null;
  if (storagePath) {
    const { data, error } = await admin.storage
      .from(LECTURE_AUDIO_BUCKET)
      .createSignedUploadUrl(storagePath);
    if (error || !data) {
      return NextResponse.json(
        { ok: false, error: "녹음 파일 업로드 주소를 만들지 못했어요." },
        { status: 500 },
      );
    }
    upload = { signedUrl: data.signedUrl, token: data.token, path: storagePath };
  }

  const { error } = await admin.from("lecture_recordings").insert({
    id,
    owner_id: ownerId,
    course_id: body.courseId,
    title: body.title,
    source: body.source,
    recorded_at: body.recordedAt ?? new Date().toISOString(),
    duration_seconds: Math.ceil(body.durationSeconds),
    mime_type: mime,
    size_bytes: body.sizeBytes,
    storage_path: storagePath,
    // An abandoned upload is purged after a day.
    audio_expires_at: storagePath ? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString() : null,
    bookmarks: body.bookmarks,
    // Saved with the row so a failed start never loses the only copy of it.
    ...(live.length ? { transcript: live, transcript_source: "live" as const } : {}),
    consent_at: new Date().toISOString(),
  });
  if (error) {
    return NextResponse.json(
      { ok: false, error: "녹음 정보를 저장하지 못했어요." },
      { status: 500 },
    );
  }
  return NextResponse.json({ ok: true, id, upload });
}
