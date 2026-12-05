import { revalidatePath } from "next/cache";
import { after, NextResponse } from "next/server";
import { z } from "zod";
import { pickRequestContext, recordAudit } from "@/lib/audit";
import { tryGetOwnerId } from "@/lib/auth";
import { deleteMaterialFile } from "@/lib/storage";
import { getAdminSupabase } from "@/lib/supabase/admin";

const ids = z.array(z.uuid()).min(1).max(1000);
const selection = z
  .object({ period: z.enum(["all", "midterm", "final", "unassigned"]), ids })
  .strict();
const move = selection.extend({ period: z.enum(["midterm", "final", "unassigned"]) });
type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Context) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId)
    return NextResponse.json({ ok: false, error: "로그인이 필요해요." }, { status: 401 });
  const input = move.safeParse(await request.json().catch(() => null));
  const course = z.uuid().safeParse((await params).id);
  if (!input.success || !course.success)
    return NextResponse.json(
      { ok: false, error: "과목과 옮길 자료를 확인해 주세요." },
      { status: 400 },
    );
  const { data, error } = await getAdminSupabase().rpc("edit_course_material_selection", {
    p_owner: ownerId,
    p_course: course.data,
    p_period: input.data.period,
    p_ids: input.data.ids,
    p_delete: false,
  });
  if (error)
    return NextResponse.json({ ok: false, error: "자료를 옮기지 못했어요." }, { status: 500 });
  revalidatePath("/dashboard/study", "layout");
  return NextResponse.json({ ok: true, ids: data.map((row) => row.id) });
}

export async function DELETE(request: Request, { params }: Context) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId)
    return NextResponse.json({ ok: false, error: "로그인이 필요해요." }, { status: 401 });
  const input = selection.safeParse(await request.json().catch(() => null));
  const course = z.uuid().safeParse((await params).id);
  if (!input.success || !course.success)
    return NextResponse.json({ ok: false, error: "삭제할 자료를 확인해 주세요." }, { status: 400 });
  const { period } = input.data;
  const { data, error } = await getAdminSupabase().rpc("edit_course_material_selection", {
    p_owner: ownerId,
    p_course: course.data,
    p_period: period,
    p_ids: input.data.ids,
    p_delete: true,
  });
  if (error)
    return NextResponse.json({ ok: false, error: "자료를 삭제하지 못했어요." }, { status: 500 });
  const deletedIds = data.map((row) => row.id);
  const paths = new Set<string>();
  for (const row of data) {
    if (row.storage_path) paths.add(row.storage_path);
    if (row.original_storage_path) paths.add(row.original_storage_path);
    if (!Array.isArray(row.upload_sources)) continue;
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
  const audit = pickRequestContext(request);
  after(async () => {
    const files = [...paths];
    let removed = 0;
    for (let offset = 0; offset < files.length; offset += 10) {
      const results = await Promise.allSettled(
        files.slice(offset, offset + 10).map((path) => deleteMaterialFile(path, ownerId)),
      );
      removed += results.filter((item) => item.status === "fulfilled" && item.value).length;
    }
    await recordAudit({
      ownerId,
      action: "material.delete",
      targetType: "course",
      targetId: course.data,
      ip: audit.ip,
      userAgent: audit.userAgent,
      metadata: { period, affected: deletedIds.length, files: paths.size, removed },
    });
  });
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/study", "layout");
  return NextResponse.json({ ok: true, ids: deletedIds });
}
