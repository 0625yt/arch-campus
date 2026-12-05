import { NextResponse } from "next/server";
import { getOwnerId, UnauthorizedError } from "@/lib/auth";
import { isAdminUserId } from "@/lib/auth/admin";
import { hasAdminMfa, isAdminJsonRequest } from "@/lib/auth/admin-assurance";
import { FeedbackPatchBody } from "@/lib/schemas/feedback";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  let ownerId: string;
  try {
    ownerId = await getOwnerId();
  } catch (e) {
    if (e instanceof UnauthorizedError) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    throw e;
  }
  if (!isAdminUserId(ownerId)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!isAdminJsonRequest(req) || !(await hasAdminMfa())) {
    return NextResponse.json({ error: "2단계 인증이 필요해요." }, { status: 403 });
  }

  const { id } = await params;
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "잘못된 요청" }, { status: 400 });
  }
  const parsed = FeedbackPatchBody.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "입력 오류", detail: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const admin = getAdminSupabase();
  const { error } = await admin
    .from("feedback")
    .update({
      status: parsed.data.status,
      admin_note: parsed.data.adminNote ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);

  if (error) {
    return NextResponse.json({ error: "피드백 상태를 저장하지 못했어요." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
