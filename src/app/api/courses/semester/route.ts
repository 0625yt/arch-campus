import { revalidatePath } from "next/cache";
import { after, NextResponse } from "next/server";
import { z } from "zod";
import { parseAcademicTermKey } from "@/lib/academic";
import { pickRequestContext, recordAudit } from "@/lib/audit";
import { tryGetOwnerId } from "@/lib/auth";
import { getAdminSupabase } from "@/lib/supabase/admin";

const body = z.object({ term: z.string(), ids: z.array(z.uuid()).min(1).max(100) }).strict();

export async function DELETE(request: Request) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId)
    return NextResponse.json({ ok: false, error: "로그인이 필요해요." }, { status: 401 });
  const input = body.safeParse(await request.json().catch(() => null));
  const term = input.success ? parseAcademicTermKey(input.data.term) : null;
  if (!input.success || !term)
    return NextResponse.json({ ok: false, error: "정리할 학기를 확인해 주세요." }, { status: 400 });
  const { data, error } = await getAdminSupabase().rpc("clear_semester_courses", {
    p_owner: ownerId,
    p_year: term.year,
    p_term: term.term,
    p_ids: input.data.ids,
  });
  if (error)
    return NextResponse.json(
      { ok: false, error: "학기 과목을 삭제하지 못했어요." },
      { status: 500 },
    );
  const audit = pickRequestContext(request);
  after(() =>
    recordAudit({
      ownerId,
      action: "course.delete",
      targetType: "semester",
      targetId: input.data.term,
      ip: audit.ip,
      userAgent: audit.userAgent,
      metadata: { affected: data ?? 0 },
    }),
  );
  revalidatePath("/dashboard", "layout");
  return NextResponse.json({ ok: true, count: data ?? 0 });
}
