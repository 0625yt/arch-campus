import { NextResponse } from "next/server";
import { MfaRequiredError } from "@/lib/mfa";
import { operationReportSchema } from "@/lib/operation-incident";
import { guardRateLimit } from "@/lib/ratelimit";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getCurrentUser } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";

type IncidentInsert = Database["public"]["Tables"]["operation_incidents"]["Insert"];

export async function POST(req: Request) {
  const user = await getCurrentUser().catch((error: unknown) => {
    if (error instanceof MfaRequiredError) return null;
    throw error;
  });
  if (!user) return NextResponse.json({ error: "로그인 후 제보할 수 있어요." }, { status: 401 });

  const parsed = operationReportSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "제보 내용을 확인해 주세요." }, { status: 400 });
  }
  const blocked = await guardRateLimit("default", `operation-report:${user.id}`);
  if (blocked) return blocked;

  const input = parsed.data;
  const admin = getAdminSupabase();
  const common = {
    owner_id: user.id,
    request_id: input.requestId,
    user_note: input.notes || null,
  };

  let report: IncidentInsert;
  if (input.source === "job") {
    const { data: failure, error } = await admin
      .from("operation_incidents")
      .select(
        "job_id, material_id, material_title, filename, related_materials, source_files, tool, stage, attempt, error_message",
      )
      .eq("owner_id", user.id)
      .eq("job_id", input.jobId)
      .eq("source", "job_failure")
      .order("occurred_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) return reportFailed();
    if (!failure) {
      return NextResponse.json({ error: "제보할 작업 오류를 찾지 못했어요." }, { status: 404 });
    }
    report = { ...common, ...failure, source: "job_report" };
  } else {
    report = {
      ...common,
      source: "upload_report",
      tool: "material-upload",
      filename: input.filename ?? null,
      error_message: input.error,
    };
  }

  const { error } = await admin
    .from("operation_incidents")
    .upsert(report, { onConflict: "owner_id,request_id", ignoreDuplicates: true });
  if (error) return reportFailed();
  return NextResponse.json({ ok: true }, { status: 201 });
}

function reportFailed() {
  return NextResponse.json(
    { error: "제보를 저장하지 못했어요. 잠시 후 다시 시도해 주세요." },
    { status: 503 },
  );
}
