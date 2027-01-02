import { NextResponse } from "next/server";
import { z } from "zod";
import { getOwnerId, UnauthorizedError } from "@/lib/auth";
import {
  deleteLectureRecording,
  getLectureRecording,
  getLectureRow,
  isLectureProcessing,
  removeLectureAudio,
  syncLectureMaterial,
  updateLectureRow,
} from "@/lib/data/lecture-recordings";
import { LECTURE_TITLE_MAX, LectureBookmarks, MAX_LINKED_MATERIALS } from "@/lib/lecture-recording";
import { logServerError } from "@/lib/server-log";
import { logKilledTranscription } from "@/lib/services/lecture-recording";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const Id = z.string().uuid();

async function owner(): Promise<string | NextResponse> {
  try {
    return await getOwnerId();
  } catch (e) {
    if (e instanceof UnauthorizedError) {
      return NextResponse.json({ ok: false, error: e.message }, { status: 401 });
    }
    throw e;
  }
}

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const ownerId = await owner();
  if (ownerId instanceof NextResponse) return ownerId;
  const id = Id.safeParse((await ctx.params).id);
  if (!id.success)
    return NextResponse.json({ ok: false, error: "잘못된 주소예요." }, { status: 400 });
  const recording = await getLectureRecording({ ownerId, id: id.data });
  if (!recording)
    return NextResponse.json({ ok: false, error: "녹음을 찾지 못했어요." }, { status: 404 });
  return NextResponse.json({ ok: true, recording });
}

const Patch = z
  .object({
    title: z.string().trim().min(1).max(LECTURE_TITLE_MAX).optional(),
    bookmarks: LectureBookmarks.optional(),
    linkedMaterialIds: z.array(z.string().uuid()).max(MAX_LINKED_MATERIALS).optional(),
  })
  .strict();

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const ownerId = await owner();
  if (ownerId instanceof NextResponse) return ownerId;
  const id = Id.safeParse((await ctx.params).id);
  const body = Patch.safeParse(await req.json().catch(() => null));
  if (!id.success || !body.success) {
    return NextResponse.json({ ok: false, error: "요청 형식이 올바르지 않아요." }, { status: 400 });
  }
  const row = await getLectureRow(ownerId, id.data);
  if (!row)
    return NextResponse.json({ ok: false, error: "녹음을 찾지 못했어요." }, { status: 404 });

  let linked = body.data.linkedMaterialIds;
  if (linked?.length && !row.course_id) linked = [];
  if (linked?.length && row.course_id) {
    // Only materials the user owns in the same course can be linked.
    const { data, error } = await getAdminSupabase()
      .from("materials")
      .select("id")
      .eq("owner_id", ownerId)
      .eq("course_id", row.course_id)
      .in("id", linked);
    // Without this, a failed read would save the recording with every link removed.
    if (error) {
      logServerError("[lectures] linked material lookup failed", error);
      return NextResponse.json(
        { ok: false, error: "연결할 자료를 확인하지 못했어요. 잠시 후 다시 시도해 주세요." },
        { status: 503 },
      );
    }
    const owned = new Set((data ?? []).map((m) => m.id));
    linked = linked.filter((m) => owned.has(m));
  }
  await updateLectureRow(ownerId, id.data, {
    ...(body.data.title ? { title: body.data.title } : {}),
    ...(body.data.bookmarks ? { bookmarks: body.data.bookmarks } : {}),
    ...(linked ? { linked_material_ids: linked } : {}),
  });
  if (body.data.title && row.material_id) {
    await syncLectureMaterial(ownerId, id.data).catch((e) =>
      logServerError("[lecture] material rename failed", e),
    );
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const ownerId = await owner();
  if (ownerId instanceof NextResponse) return ownerId;
  const id = Id.safeParse((await ctx.params).id);
  if (!id.success)
    return NextResponse.json({ ok: false, error: "잘못된 주소예요." }, { status: 400 });
  const row = await getLectureRow(ownerId, id.data);
  if (!row) return NextResponse.json({ ok: true });
  // A live run holds this month's reserved minutes and is already paying the AI provider;
  // deleting it would free those minutes for another recording before the bill is logged.
  if (isLectureProcessing(row)) {
    return NextResponse.json(
      {
        ok: false,
        error: "정리 중인 녹음은 끝난 뒤에 지울 수 있어요. 잠시 후 다시 시도해 주세요.",
      },
      { status: 409 },
    );
  }
  if (row.storage_path && !row.audio_deleted_at) {
    // Keep the row if the audio could not be removed, so it is not orphaned in storage.
    if (!(await removeLectureAudio(row.storage_path, ownerId))) {
      return NextResponse.json(
        { ok: false, error: "녹음 파일을 지우지 못했어요. 잠시 후 다시 시도해 주세요." },
        { status: 500 },
      );
    }
  }
  const removed = await deleteLectureRecording(ownerId, id.data).catch((e) => {
    logServerError("[lecture] delete failed", e);
    return null;
  });
  if (!removed)
    return NextResponse.json({ ok: false, error: "녹음을 지우지 못했어요." }, { status: 500 });
  if (removed.result === "busy") {
    return NextResponse.json(
      { ok: false, error: "정리가 막 시작됐어요. 끝난 뒤에 다시 지워 주세요." },
      { status: 409 },
    );
  }
  if (removed.killedRun) {
    await logKilledTranscription({
      ownerId,
      recordingId: id.data,
      durationSeconds: removed.killedRun.durationSeconds,
      keepMinutes: true,
      startedAt: removed.killedRun.startedAt,
    });
  }
  return NextResponse.json({ ok: true });
}
