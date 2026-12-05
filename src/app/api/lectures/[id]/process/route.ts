import { after, NextResponse } from "next/server";
import { z } from "zod";
import { getOwnerId, UnauthorizedError } from "@/lib/auth";
import {
  claimLectureForProcessing,
  getLectureMinutesUsage,
  getLectureRow,
  LECTURE_AUDIO_BUCKET,
  updateLectureRow,
} from "@/lib/data/lecture-recordings";
import { TranscriptSegment } from "@/lib/lecture-recording";
import { guardRateLimit } from "@/lib/ratelimit";
import { processLectureRecording } from "@/lib/services/lecture-recording";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 300;

const Body = z
  .object({
    /** "live": use the free in-browser transcript captured during recording. */
    mode: z.enum(["gemini", "live"]).default("gemini"),
    liveTranscript: z.array(TranscriptSegment).max(5000).optional(),
  })
  .strict();

/**
 * Starts transcription + organizing in the background. A recording that already has
 * a transcript only re-runs the text step, so it does not count against minutes.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  let ownerId: string;
  try {
    ownerId = await getOwnerId();
  } catch (e) {
    if (e instanceof UnauthorizedError) {
      return NextResponse.json({ ok: false, error: e.message }, { status: 401 });
    }
    throw e;
  }
  const id = z
    .string()
    .uuid()
    .safeParse((await ctx.params).id);
  const body = Body.safeParse(await req.json().catch(() => ({})));
  if (!id.success || !body.success) {
    return NextResponse.json({ ok: false, error: "요청 형식이 올바르지 않아요." }, { status: 400 });
  }
  const row = await getLectureRow(ownerId, id.data);
  if (!row)
    return NextResponse.json({ ok: false, error: "녹음을 찾지 못했어요." }, { status: 404 });

  const hasTranscript = Array.isArray(row.transcript) && row.transcript.length > 0;
  const live = body.data.mode === "live" ? (body.data.liveTranscript ?? []) : [];
  if (body.data.mode === "live" && !hasTranscript && live.length === 0) {
    return NextResponse.json(
      { ok: false, error: "실시간 받아쓰기 내용이 없어요. 정확한 받아쓰기로 진행해 주세요." },
      { status: 422 },
    );
  }

  if (!hasTranscript && body.data.mode === "gemini") {
    if (!row.storage_path || row.audio_deleted_at) {
      return NextResponse.json(
        { ok: false, error: "서버에 녹음 파일이 없어요. 파일을 다시 올려 주세요." },
        { status: 409 },
      );
    }
    const { data: object } = await getAdminSupabase()
      .storage.from(LECTURE_AUDIO_BUCKET)
      .list(ownerId, { search: row.storage_path.slice(ownerId.length + 1), limit: 1 });
    if (!object?.length) {
      return NextResponse.json(
        { ok: false, error: "녹음 파일 업로드가 끝나지 않았어요. 잠시 후 다시 시도해 주세요." },
        { status: 409 },
      );
    }
    const usage = await getLectureMinutesUsage(ownerId);
    if (Math.ceil(row.duration_seconds / 60) > usage.remainingMinutes) {
      return NextResponse.json(
        {
          ok: false,
          kind: "lecture-minutes",
          error: `이번 달 받아쓰기 ${usage.limitMinutes}분 중 ${usage.usedMinutes}분을 썼어요. 실시간 받아쓰기로 정리하거나 다음 달에 이용해 주세요.`,
          usage,
        },
        { status: 429 },
      );
    }
  }

  const blocked = await guardRateLimit("ai", ownerId);
  if (blocked) return blocked;

  if (!(await claimLectureForProcessing(ownerId, id.data))) {
    return NextResponse.json({ ok: true, alreadyRunning: true });
  }
  if (hasTranscript) await updateLectureRow(ownerId, id.data, { stage: "organizing" });

  after(() =>
    processLectureRecording({
      ownerId,
      recordingId: id.data,
      liveTranscript: live.length ? live : undefined,
    }),
  );
  return NextResponse.json({ ok: true });
}
