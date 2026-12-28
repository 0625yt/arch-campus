import { NextResponse } from "next/server";
import { getOwnerId, UnauthorizedError } from "@/lib/auth";
import { logServerError } from "@/lib/server-log";
import { createSignedReadUrl } from "@/lib/storage";
import { studentMessage } from "@/lib/student-error";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { isOwnedMaterialPath } from "@/lib/upload-policy";

export const runtime = "nodejs";

interface OkResp {
  ok: true;
  url: string;
}
interface ErrResp {
  ok: false;
  error: string;
}

/**
 * 변환 실패 시 원본 Office 파일을 사용자가 다운받을 수 있게 signed URL 발급.
 * `?as=pdf`: 문제 풀이에서 근거 쪽을 바로 여는 용도 — 화면에 그릴 수 있는 PDF만 준다.
 * original_storage_path가 있으면 그걸, 없으면 storage_path를 노출.
 */
export async function GET(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
): Promise<NextResponse<OkResp | ErrResp>> {
  let ownerId: string;
  try {
    ownerId = await getOwnerId();
  } catch (e) {
    if (e instanceof UnauthorizedError) {
      return NextResponse.json({ ok: false, error: e.message }, { status: 401 });
    }
    throw e;
  }
  const { id } = await ctx.params;

  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("materials")
    .select("storage_path, original_storage_path, mime_type")
    .eq("id", id)
    .eq("owner_id", ownerId)
    .maybeSingle();

  if (error || !data) {
    return NextResponse.json({ ok: false, error: "자료를 찾을 수 없어요" }, { status: 404 });
  }
  const asPdf = new URL(req.url).searchParams.get("as") === "pdf";
  if (asPdf && data.mime_type !== "application/pdf")
    return NextResponse.json(
      { ok: false, error: "이 자료는 쪽으로 바로 열 수 없어요. 자료 화면에서 확인해 주세요." },
      { status: 404 },
    );
  const path = asPdf
    ? (data.storage_path as string | null)
    : ((data.original_storage_path as string | null) ?? (data.storage_path as string | null));
  if (!path) {
    return NextResponse.json({ ok: false, error: "원본 파일이 없어요" }, { status: 404 });
  }
  if (!isOwnedMaterialPath(ownerId, path))
    return NextResponse.json(
      { ok: false, error: "원본 파일의 소유권을 확인하지 못했어요." },
      { status: 403 },
    );
  try {
    const url = await createSignedReadUrl({ storagePath: path, ownerId });
    return NextResponse.json({ ok: true, url });
  } catch (e) {
    logServerError("[materials.original-url] failed", e);
    return NextResponse.json(
      {
        ok: false,
        error: studentMessage(e, "원본 파일을 열지 못했어요. 잠시 후 다시 시도해 주세요."),
      },
      { status: 500 },
    );
  }
}
