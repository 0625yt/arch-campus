import { NextResponse } from "next/server";
import { ZodError, z } from "zod";
import { getOwnerId, UnauthorizedError } from "@/lib/auth";
import { apiConsentMissing } from "@/lib/data/consent";
import { recordUploadFailure } from "@/lib/data/operation-incidents";
import { uploadAllowanceError } from "@/lib/plan-quota";
import { checkRateLimit } from "@/lib/ratelimit";
import { logServerError } from "@/lib/server-log";
import { createMaterialUploadUrl } from "@/lib/storage";
import { assertStorageQuota, StorageQuotaError } from "@/lib/storage-quota";
import { studentMessage } from "@/lib/student-error";
import { MAX_UPLOAD_BYTES, validateMaterialUpload } from "@/lib/upload-policy";

export const runtime = "nodejs";

const Body = z.object({
  filename: z.string().min(1).max(300),
  size: z.number().int().nonnegative().optional(),
  /**
   * Space a merge upload will take, sent with the first file so a full quota fails before any
   * PUT. A PDF merge keeps the originals and stores the merged copy too, so it counts twice.
   */
  batchSize: z
    .number()
    .int()
    .nonnegative()
    .max(MAX_UPLOAD_BYTES * 20)
    .optional(),
});

interface OkResponse {
  ok: true;
  signedUrl: string;
  storagePath: string;
  materialId: string;
  token: string;
}

interface ErrResponse {
  ok: false;
  error: string;
}

/**
 * Direct upload용 signed URL 발급.
 *
 * Vercel Functions의 요청 본문 4.5MB 제한을 우회하려고 클라이언트가 Storage로
 * 직접 PUT하는 패턴. 흐름:
 *
 *   1) (여기) 인증 + `<ownerId>/<materialId>.<ext>` storagePath 생성
 *      → service-role로 signed upload URL 발급
 *   2) 클라이언트가 signedUrl + token으로 Supabase Storage에 PUT (브라우저 → Storage 직통)
 *   3) 클라이언트가 /api/materials/finalize에 storagePath·meta 넘김 → 파싱·INSERT·잡 큐잉
 *
 * 보안: signed URL은 storagePath까지 고정. ownerId prefix가 박혀있어 다른 사용자
 * 영역에 침범 불가. (admin.ts §4-1 storage 규칙.)
 */
export async function POST(req: Request): Promise<NextResponse<OkResponse | ErrResponse>> {
  let ownerId: string;
  try {
    ownerId = await getOwnerId();
  } catch (e) {
    if (e instanceof UnauthorizedError) {
      return NextResponse.json({ ok: false, error: e.message }, { status: 401 });
    }
    throw e;
  }
  if (await apiConsentMissing(ownerId)) {
    return NextResponse.json(
      { ok: false, error: "이용약관과 개인정보 처리방침에 동의한 뒤에 올릴 수 있어요." },
      { status: 403 },
    );
  }

  let body: z.infer<typeof Body>;
  try {
    const raw = await req.json();
    body = Body.parse(raw);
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

  const invalid = validateMaterialUpload({ name: body.filename, size: body.size });
  if (invalid) return NextResponse.json({ ok: false, error: invalid }, { status: 422 });

  const allowance = await uploadAllowanceError(ownerId);
  if (allowance) {
    return NextResponse.json({ ok: false, error: allowance.error }, { status: allowance.status });
  }

  // Each URL lets the client PUT up to the bucket's 60MB whatever size it declared, and the
  // quota counts only what is already stored. This limit bounds how far ahead of the count an
  // account can get (30 URLs an hour, the same pace finalize already allows).
  const limited = await checkRateLimit("upload", `upload-url:${ownerId}`);
  if (!limited.success) {
    return NextResponse.json(
      {
        ok: false,
        error: limited.unavailable
          ? "요청 제한을 확인하지 못했어요. 잠시 후 다시 시도해주세요."
          : "파일 업로드 횟수가 한도를 넘었어요. 잠시 후 다시 시도해주세요.",
      },
      { status: limited.unavailable ? 503 : 429, headers: limited.headers },
    );
  }

  try {
    await assertStorageQuota(ownerId, Math.max(body.size ?? MAX_UPLOAD_BYTES, body.batchSize ?? 0));
  } catch (e) {
    if (e instanceof StorageQuotaError) {
      return NextResponse.json({ ok: false, error: e.message }, { status: e.status });
    }
    throw e;
  }

  try {
    const target = await createMaterialUploadUrl({ ownerId, filename: body.filename });
    return NextResponse.json({
      ok: true,
      signedUrl: target.signedUrl,
      storagePath: target.storagePath,
      materialId: target.materialId,
      token: target.token,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "URL 발급 실패";
    recordUploadFailure({
      ownerId,
      filenames: [body.filename],
      stage: "upload-url",
      message,
    });
    logServerError("[materials.upload-url] failed", e);
    return NextResponse.json(
      {
        ok: false,
        error: studentMessage(e, "업로드를 준비하지 못했어요. 잠시 후 다시 시도해 주세요."),
      },
      { status: 500 },
    );
  }
}
