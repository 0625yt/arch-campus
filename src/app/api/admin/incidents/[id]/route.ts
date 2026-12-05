import { NextResponse } from "next/server";
import { z } from "zod";
import { DEV_FALLBACK_USER_ID, tryGetOwnerId } from "@/lib/auth";
import { isAdminUserId } from "@/lib/auth/admin";
import { hasAdminMfa, isAdminJsonRequest } from "@/lib/auth/admin-assurance";
import { incidentStatuses } from "@/lib/operation-incident";
import { getAdminSupabase } from "@/lib/supabase/admin";

const reviewInput = z.object({ status: z.enum(incidentStatuses) });

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId || ownerId === DEV_FALLBACK_USER_ID || !isAdminUserId(ownerId)) {
    return NextResponse.json({ error: "접근할 수 없어요." }, { status: 404 });
  }
  if (!isAdminJsonRequest(req) || !(await hasAdminMfa())) {
    return NextResponse.json(
      { error: "보안 설정에서 2단계 인증을 완료해 주세요." },
      { status: 403 },
    );
  }

  const id = z.uuid().safeParse((await params).id);
  const input = reviewInput.safeParse(await req.json().catch(() => null));
  if (!id.success || !input.success) {
    return NextResponse.json({ error: "상태를 확인해 주세요." }, { status: 400 });
  }

  const { data, error } = await getAdminSupabase()
    .from("operation_incidents")
    .update({
      status: input.data.status,
      reviewed_at: input.data.status === "new" ? null : new Date().toISOString(),
    })
    .eq("id", id.data)
    .select("id")
    .maybeSingle();
  if (error) {
    return NextResponse.json({ error: "상태를 저장하지 못했어요." }, { status: 503 });
  }
  if (!data) return NextResponse.json({ error: "오류 기록이 없어요." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
