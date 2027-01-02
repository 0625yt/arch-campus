import { NextResponse } from "next/server";
import { z } from "zod";
import { DEV_FALLBACK_USER_ID, tryGetOwnerId } from "@/lib/auth";
import { isAdminUserId } from "@/lib/auth/admin";
import { hasAdminMfa, isAdminJsonRequest } from "@/lib/auth/admin-assurance";
import { logServerError } from "@/lib/server-log";
import { getAdminSupabase } from "@/lib/supabase/admin";

const reviewInput = z.object({ action: z.enum(["approve", "reject"]) });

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
    return NextResponse.json({ error: "요청을 확인해 주세요." }, { status: 400 });
  }

  const { data, error } = await getAdminSupabase().rpc("review_calendar_submission", {
    p_id: id.data,
    p_reviewer: ownerId,
    p_approve: input.data.action === "approve",
  });
  if (error) {
    logServerError("[admin.academic-calendars] review failed", error);
    return NextResponse.json({ error: "처리하지 못했어요. 다시 눌러 주세요." }, { status: 503 });
  }
  if (data === "not_found") {
    return NextResponse.json({ error: "이미 처리했거나 바뀐 제출이에요." }, { status: 409 });
  }
  if (data === "no_source") {
    return NextResponse.json(
      { error: "출처로 남길 https 주소가 없어요. 주소로 낸 제출을 승인해 주세요." },
      { status: 409 },
    );
  }
  return NextResponse.json({ ok: true });
}
