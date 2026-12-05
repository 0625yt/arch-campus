import { after, NextResponse } from "next/server";
import { z } from "zod";
import { DEV_FALLBACK_USER_ID, tryGetOwnerId } from "@/lib/auth";
import { isAdminUserId } from "@/lib/auth/admin";
import { hasAdminMfa, isAdminJsonRequest } from "@/lib/auth/admin-assurance";
import { getJob } from "@/lib/data/jobs";
import { dispatchMaterialJob } from "@/lib/services/dispatch-material-job";
import { runRecoveredMaterialJob } from "@/lib/services/recover-material-job";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 300;
const headers = { "Cache-Control": "private, no-store" };

function failure(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const adminId = await tryGetOwnerId();
  if (!adminId || adminId === DEV_FALLBACK_USER_ID || !isAdminUserId(adminId))
    return failure("오류 기록을 찾을 수 없어요.", 404);

  if (!isAdminJsonRequest(req)) return failure("복구 요청 형식을 확인해 주세요.", 403);
  if (!(await hasAdminMfa())) return failure("보안 설정에서 2단계 인증을 완료해 주세요.", 403);
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return failure("오류 기록을 찾을 수 없어요.", 404);

  const { data, error } = await getAdminSupabase().rpc("request_incident_recovery", {
    p_incident_id: id.data,
    p_admin_id: adminId,
  });
  const recovery = data?.[0];
  if (error || !recovery) return failure("복구를 시작하지 못했어요.", 503);
  if (recovery.outcome === "missing") return failure("오류 기록을 찾을 수 없어요.", 404);
  if (recovery.outcome === "already_requested")
    return NextResponse.json({ ok: true }, { status: 202, headers });
  if (recovery.outcome !== "queued" || !recovery.owner_id || !recovery.job_id)
    return failure("현재 상태에서는 이 작업을 재실행할 수 없어요.", 409);

  const job = { jobId: recovery.job_id, ownerId: recovery.owner_id };
  after(async () => {
    if (await dispatchMaterialJob(job)) return;
    const pending = await getJob(job);
    if (pending?.status === "pending" && pending.retryCount === 1)
      await runRecoveredMaterialJob(pending);
  });
  return NextResponse.json({ ok: true }, { status: 202, headers });
}
