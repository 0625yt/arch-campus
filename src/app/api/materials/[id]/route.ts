import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { ZodError, z } from "zod";
import { pickRequestContext, recordAudit } from "@/lib/audit";
import { tryGetOwnerId } from "@/lib/auth";
import { findLectureByMaterial, isLectureMaterial } from "@/lib/data/lecture-recordings";
import { LECTURE_TITLE_MAX } from "@/lib/lecture-recording";
import { forgetExtractions } from "@/lib/parsers/cache";
import { logServerError } from "@/lib/server-log";
import { deleteMaterialFile } from "@/lib/storage";
import { studentMessage } from "@/lib/student-error";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/types";

type MaterialUpdate = Database["public"]["Tables"]["materials"]["Update"];

export const runtime = "nodejs";

function bustMaterialCache() {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/study", "layout");
}

interface OkResponse {
  ok: true;
  material?: { id: string; title: string };
}

interface ErrResponse {
  ok: false;
  error: string;
}

const PatchBody = z
  .object({
    title: z.string().min(1).max(160).optional(),
    course_id: z.string().uuid().nullable().optional(),
  })
  .strict();

export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
): Promise<NextResponse<OkResponse | ErrResponse>> {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) {
    return NextResponse.json({ ok: false, error: "로그인이 필요해요" }, { status: 401 });
  }
  const { id } = await ctx.params;
  if (!id) {
    return NextResponse.json(
      { ok: false, error: "대상을 찾지 못했어요. 새로고침한 뒤 다시 시도해 주세요." },
      { status: 400 },
    );
  }

  let body: z.infer<typeof PatchBody>;
  try {
    body = PatchBody.parse(await req.json());
  } catch (e) {
    return NextResponse.json(
      {
        ok: false,
        error: studentMessage(
          e instanceof ZodError ? e.issues[0]?.message : e,
          "입력한 내용을 다시 확인해 주세요.",
        ),
      },
      { status: 400 },
    );
  }

  const update: Pick<MaterialUpdate, "title" | "course_id"> = {};
  if (body.title !== undefined) {
    const t = body.title.normalize("NFC").trim();
    if (!t) {
      return NextResponse.json({ ok: false, error: "제목은 비울 수 없어요" }, { status: 400 });
    }
    update.title = t;
  }
  if (body.course_id !== undefined) update.course_id = body.course_id;

  if (Object.keys(update).length === 0) {
    return NextResponse.json({ ok: false, error: "수정할 항목이 없어요" }, { status: 400 });
  }

  const admin = getAdminSupabase();

  // A class page lives inside a course, and its title is shorter than a file's.
  const limited =
    update.course_id === null || (update.title?.length ?? 0) > LECTURE_TITLE_MAX
      ? await isLectureMaterial(ownerId, id)
      : false;
  if (limited) {
    return NextResponse.json(
      {
        ok: false,
        error:
          update.course_id === null
            ? "녹음한 수업은 과목 안에만 둘 수 있어요."
            : `녹음한 수업 제목은 ${LECTURE_TITLE_MAX}자까지 쓸 수 있어요.`,
      },
      { status: 400 },
    );
  }

  // course_id 옮길 때는 그 강의가 본인 소유인지 확인
  if (typeof update.course_id === "string") {
    const { data: course } = await admin
      .from("courses")
      .select("id")
      .eq("id", update.course_id)
      .eq("owner_id", ownerId)
      .maybeSingle();
    if (!course) {
      return NextResponse.json({ ok: false, error: "옮길 강의를 찾을 수 없어요" }, { status: 404 });
    }
  }

  // A class transcript is shown through its recording, so the two are renamed and moved together.
  const { error: lectureError } = await admin
    .from("lecture_recordings")
    .update(update)
    .eq("material_id", id)
    .eq("owner_id", ownerId);
  if (lectureError) {
    logServerError("[materials] lecture update failed", lectureError);
    return NextResponse.json(
      { ok: false, error: "자료를 수정하지 못했어요. 잠시 후 다시 시도해 주세요." },
      { status: 500 },
    );
  }

  const { data, error } = await admin
    .from("materials")
    .update(update)
    .eq("id", id)
    .eq("owner_id", ownerId)
    .select("id, title")
    .maybeSingle();

  if (error) {
    logServerError("[materials]", error);
    return NextResponse.json(
      { ok: false, error: "자료를 수정하지 못했어요. 잠시 후 다시 시도해 주세요." },
      { status: 500 },
    );
  }
  if (!data) {
    return NextResponse.json({ ok: false, error: "자료를 찾을 수 없어요" }, { status: 404 });
  }

  bustMaterialCache();
  return NextResponse.json({ ok: true, material: { id: data.id, title: data.title } });
}

/**
 * 자료 삭제 — DB 행 + Storage 원본 파일 둘 다.
 * Storage 실패해도 DB는 지움 (사용자 시야에서는 사라지는 게 우선,
 * 고아 파일은 백오피스에서 정리 가능). DB 실패 시는 throw.
 */
export async function DELETE(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
): Promise<NextResponse<OkResponse | ErrResponse>> {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) {
    return NextResponse.json({ ok: false, error: "로그인이 필요해요" }, { status: 401 });
  }
  const { id } = await ctx.params;
  if (!id) {
    return NextResponse.json(
      { ok: false, error: "대상을 찾지 못했어요. 새로고침한 뒤 다시 시도해 주세요." },
      { status: 400 },
    );
  }

  const admin = getAdminSupabase();

  // Without a course, this copy is the only way back to the recording it came from.
  const lecture = await findLectureByMaterial(ownerId, id);
  if (lecture && !lecture.courseId) {
    return NextResponse.json(
      { ok: false, error: "과목으로 옮긴 뒤 강의 녹음에서 지워 주세요." },
      { status: 409 },
    );
  }

  // Storage path 미리 조회 — DB 지운 다음엔 못 찾음
  const { data: row, error: fetchErr } = await admin
    .from("materials")
    .select("storage_path, original_storage_path, upload_sources")
    .eq("id", id)
    .eq("owner_id", ownerId)
    .maybeSingle();

  if (fetchErr) {
    logServerError("[materials]", fetchErr);
    return NextResponse.json(
      { ok: false, error: "자료를 불러오지 못했어요. 잠시 후 다시 시도해 주세요." },
      { status: 500 },
    );
  }
  if (!row) {
    return NextResponse.json({ ok: false, error: "자료를 찾을 수 없어요" }, { status: 404 });
  }

  const { error: delErr, count } = await admin
    .from("materials")
    .delete({ count: "exact" })
    .eq("id", id)
    .eq("owner_id", ownerId);

  if (delErr) {
    logServerError("[materials]", delErr);
    return NextResponse.json(
      { ok: false, error: "자료를 삭제하지 못했어요. 잠시 후 다시 시도해 주세요." },
      { status: 500 },
    );
  }
  if (!count) {
    return NextResponse.json({ ok: false, error: "자료를 찾을 수 없어요" }, { status: 404 });
  }

  // Storage 정리 — 실패해도 DB 트랜잭션은 이미 완료됐고 사용자 화면에선 사라짐.
  // 변환 전 원본과 합치기 전 파일도 지운다: 남으면 저장 용량에 계속 잡힌다(과목 일괄 삭제와 같은 규칙).
  const paths = new Set<string>();
  if (row.storage_path) paths.add(row.storage_path);
  if (row.original_storage_path) paths.add(row.original_storage_path);
  if (Array.isArray(row.upload_sources)) {
    for (const source of row.upload_sources) {
      if (
        source &&
        typeof source === "object" &&
        "storagePath" in source &&
        typeof source.storagePath === "string"
      )
        paths.add(source.storagePath);
    }
  }
  await Promise.allSettled([...paths].map((path) => deleteMaterialFile(path, ownerId)));

  // 감사 로그 (fire-and-forget) — PIPA 24h 대응
  const auditCtx = pickRequestContext(req);
  void recordAudit({
    ownerId,
    action: "material.delete",
    targetType: "material",
    targetId: id,
    ip: auditCtx.ip,
    userAgent: auditCtx.userAgent,
    metadata: { storagePath: row.storage_path },
  });

  forgetExtractions(ownerId);
  bustMaterialCache();
  return NextResponse.json({ ok: true });
}
