import { NextResponse } from "next/server";
import { z } from "zod";
import { pickRequestContext, recordAudit } from "@/lib/audit";
import { DEV_FALLBACK_USER_ID, tryGetOwnerId } from "@/lib/auth";
import { isAdminUserId } from "@/lib/auth/admin";
import { adminSecuritySettings, hasAdminMfa } from "@/lib/auth/admin-assurance";
import { incidentSourceFiles } from "@/lib/data/incident-source-files";
import { createSignedReadUrl } from "@/lib/storage";
import { getAdminSupabase } from "@/lib/supabase/admin";

const routeParams = z.object({ id: z.uuid(), key: z.string().regex(/^[a-f0-9]{64}$/u) });
const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

function unavailable() {
  return NextResponse.json({ error: "다운로드할 원본 파일이 없어요." }, { status: 404, headers });
}

function temporaryFailure() {
  return NextResponse.json(
    { error: "원본을 확인하지 못했어요. 잠시 후 다시 시도해 주세요." },
    { status: 503, headers },
  );
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string; key: string }> },
) {
  const adminId = await tryGetOwnerId();
  if (!adminId || adminId === DEV_FALLBACK_USER_ID || !isAdminUserId(adminId)) return unavailable();
  const route = routeParams.safeParse(await params);
  if (!route.success) return unavailable();
  if (!(await hasAdminMfa()))
    return NextResponse.redirect(new URL(adminSecuritySettings, req.url), { status: 303, headers });

  const db = getAdminSupabase();
  const { data: incident, error } = await db
    .from("operation_incidents")
    .select("id, owner_id, source_files")
    .eq("id", route.data.id)
    .maybeSingle();
  if (error) return temporaryFailure();
  if (!incident) return unavailable();
  const file = incidentSourceFiles(incident.owner_id, incident.source_files).find(
    (entry) => entry.key === route.data.key,
  );
  if (!file) return unavailable();

  if (file.materialId) {
    const { data: material, error: materialError } = await db
      .from("materials")
      .select("id")
      .eq("id", file.materialId)
      .eq("owner_id", incident.owner_id)
      .maybeSingle();
    if (materialError) return temporaryFailure();
    if (!material) return unavailable();
  }

  let url: string;
  try {
    url = await createSignedReadUrl({
      ownerId: incident.owner_id,
      storagePath: file.storagePath,
      ttlSec: 60,
      downloadName: file.filename,
    });
  } catch {
    return unavailable();
  }
  const audited = await recordAudit({
    ...pickRequestContext(req),
    ownerId: adminId,
    action: "material.download",
    targetType: "operation_incident",
    targetId: incident.id,
    metadata: { fileKey: file.key },
  });
  if (!audited) return temporaryFailure();
  return NextResponse.redirect(url, { status: 303, headers });
}
