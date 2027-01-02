import { after, NextResponse } from "next/server";
import { z } from "zod";
import { lectureReserveUsd } from "@/lib/ai-budget";
import { getOwnerId, UnauthorizedError } from "@/lib/auth";
import {
  claimLectureForProcessing,
  claimLectureTranscription,
  getLectureMinutesUsage,
  getLectureRow,
  LECTURE_AUDIO_BUCKET,
  type LectureMinutesUsage,
} from "@/lib/data/lecture-recordings";
import { usesTranscriptAllowance } from "@/lib/lecture-recording";
import { claimPlanUsage, type QuotaClaim } from "@/lib/plan-quota";
import { guardRateLimit } from "@/lib/ratelimit";
import { logKilledTranscription, processLectureRecording } from "@/lib/services/lecture-recording";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 300;

const Body = z
  .object({
    /** Re-run only the text step on a finished recording (e.g. after linking materials). */
    reorganize: z.boolean().default(false),
  })
  .strict();

function minutesLimitResponse(usage: LectureMinutesUsage) {
  return NextResponse.json(
    {
      ok: false,
      kind: "lecture-minutes",
      error:
        usage.limitMinutes === 0
          ? "지금 요금제에는 녹음 파일 받아쓰기가 없어요. 받아쓴 글(txt)을 올리면 정리해 드려요."
          : `이번 달 받아쓰기 ${usage.limitMinutes}분 중 ${usage.usedMinutes}분을 썼어요. 실시간 받아쓰기로 정리하거나 다음 달에 이용해 주세요.`,
      usage,
    },
    { status: 429 },
  );
}

/**
 * Starts transcription + organizing in the background. A recording that already has
 * a transcript (live transcript, or a re-run) only repeats the text step, so it does
 * not count against the monthly minutes.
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
  if (row.status === "ready" && !body.data.reorganize) {
    return NextResponse.json({ ok: true, alreadyDone: true });
  }

  if (!hasTranscript) {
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
  }

  // Turn away a recording that cannot fit before holding AI budget for it. The locked claim
  // below stays the real check (this read can race with another start).
  if (!hasTranscript) {
    const usage = await getLectureMinutesUsage(ownerId, new Date(), id.data);
    if (Math.ceil((row.duration_seconds ?? 0) / 60) > usage.remainingMinutes) {
      return minutesLimitResponse(usage);
    }
  }

  const blocked = await guardRateLimit("ai", ownerId, {
    aiReserveUsd: lectureReserveUsd(row.duration_seconds, !hasTranscript),
  });
  if (blocked) return blocked;

  let claim: QuotaClaim | null = null;
  let claimedAt: string | null;
  if (hasTranscript) {
    // Text step only: no transcription minutes are used. Notes for a transcript the student
    // brought, and a re-run, count as one organised transcript; finishing a paid transcription
    // whose notes failed does not.
    if (
      usesTranscriptAllowance({
        live: row.transcript_source === "live",
        reorganize: body.data.reorganize,
        errorMessage: row.error_message,
      })
    ) {
      const quota = await claimPlanUsage(ownerId, [{ meter: "transcript" }]);
      if (!quota.ok) return quota.response;
      claim = quota.claim;
    }
    claimedAt = await claimLectureForProcessing(ownerId, id.data, {
      allowReady: body.data.reorganize,
    }).catch(async (error: unknown) => {
      await claim?.release();
      throw error;
    });
  } else {
    // Minutes check and claim happen under one per-user lock (0065).
    const minutes = await claimLectureTranscription(ownerId, id.data);
    if (minutes.kind === "limit") return minutesLimitResponse(minutes.usage);
    if (minutes.kind === "stalled") {
      return NextResponse.json(
        {
          ok: false,
          error: "이 녹음은 받아쓰다가 세 번 멈췄어요. 녹음을 둘로 나눠 다시 올려 주세요.",
        },
        { status: 409 },
      );
    }
    claimedAt = minutes.kind === "claimed" ? minutes.claimedAt : null;
    if (claimedAt && row.status === "processing" && row.stage === "transcribing") {
      // The replaced run's cost was never logged. Its minutes now belong to this run.
      await logKilledTranscription({
        ownerId,
        recordingId: id.data,
        durationSeconds: row.duration_seconds,
        keepMinutes: false,
        startedAt: row.processing_started_at,
      });
    }
  }
  if (!claimedAt) {
    await claim?.release();
    return NextResponse.json({ ok: true, alreadyRunning: true });
  }

  const runClaimedAt = claimedAt;
  after(async () => {
    const organized = await processLectureRecording({
      ownerId,
      recordingId: id.data,
      claimedAt: runClaimedAt,
    });
    if (!organized) await claim?.release();
  });
  return NextResponse.json({ ok: true });
}
