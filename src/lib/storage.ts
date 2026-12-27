import { randomUUID } from "node:crypto";
import { logServerError } from "@/lib/server-log";
import { assertStorageQuota } from "./storage-quota";
import { getAdminSupabase } from "./supabase/admin";
import { isOwnedMaterialPath } from "./upload-policy";

const BUCKET = "materials";

export interface UploadedFile {
  storagePath: string;
  bytes: Uint8Array;
  size: number;
  mimeType: string;
  filename: string;
}

/**
 * 파일을 받아 Storage에 저장 + 바이트도 같이 반환.
 * 경로 규칙: <ownerId>/<materialId>.<ext>  ← 0002_storage.sql RLS와 일치
 *
 * service-role을 쓰지만 path prefix가 ownerId로 잠겨있어 다른 사용자 데이터 접근 불가.
 */
export async function storeMaterialFile(opts: {
  ownerId: string;
  materialId?: string;
  file: File | Blob;
  filename: string;
  mimeType?: string;
}): Promise<UploadedFile> {
  const materialId = opts.materialId ?? randomUUID();
  const ext = extensionOf(opts.filename);
  const storagePath = `${opts.ownerId}/${materialId}${ext ? `.${ext}` : ""}`;

  const arrayBuffer = await opts.file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  await assertStorageQuota(opts.ownerId, bytes.byteLength);
  const mimeType =
    opts.mimeType ??
    ("type" in opts.file ? (opts.file as File).type : "") ??
    "application/octet-stream";

  const admin = getAdminSupabase();
  const { error } = await admin.storage.from(BUCKET).upload(storagePath, bytes, {
    contentType: mimeType,
    upsert: false,
  });
  if (error) {
    logServerError("[storage] upload failed", error.message);
    throw new Error("파일을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.", { cause: error });
  }

  return {
    storagePath,
    bytes,
    size: bytes.byteLength,
    mimeType,
    filename: opts.filename,
  };
}

const MAX_REGISTRABLE_AGE_MS = 6 * 24 * 60 * 60 * 1000;

/** The uploaded file cannot be registered. The message is safe to show; carries the HTTP status. */
export class UploadNotRegistrableError extends Error {
  constructor(
    message: string,
    readonly status: 410 | 503,
  ) {
    super(message);
  }
}

/**
 * Refuses to register a file uploaded more than 6 days ago, or one whose age cannot be read.
 * Cleanup (0069) deletes unregistered files from day 7, so a file it has listed can no longer
 * turn into a material. A repeat of a registration that already went through is let past: the
 * insert then conflicts and the caller returns the existing material.
 */
export async function assertRegistrableUploads(opts: {
  ownerId: string;
  materialId: string;
  paths: string[];
}): Promise<void> {
  const admin = getAdminSupabase();
  const bucket = admin.storage.from(BUCKET);
  const files = await Promise.all(
    opts.paths.map(async (path) => {
      const name = path.slice(opts.ownerId.length + 1);
      const { data, error } = await bucket.list(opts.ownerId, { search: name, limit: 10 });
      return { error, createdAt: data?.find((file) => file.name === name)?.created_at };
    }),
  );
  let problem: UploadNotRegistrableError | null = null;
  for (const { error, createdAt } of files) {
    if (error) {
      logServerError("[storage] upload age lookup failed", error);
      problem = new UploadNotRegistrableError(
        "올린 파일을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.",
        503,
      );
    } else if (!createdAt || Date.now() - Date.parse(createdAt) > MAX_REGISTRABLE_AGE_MS) {
      problem = new UploadNotRegistrableError(
        "올린 파일의 보관 기간이 지났어요. 파일을 다시 올려 주세요.",
        410,
      );
      break;
    }
  }
  if (!problem) return;
  const { data: registered } = await admin
    .from("materials")
    .select("id")
    .eq("id", opts.materialId)
    .eq("owner_id", opts.ownerId)
    .maybeSingle();
  if (!registered) throw problem;
}

export async function downloadMaterialFile(
  storagePath: string,
  ownerId: string,
): Promise<Uint8Array> {
  if (!isOwnedMaterialPath(ownerId, storagePath))
    throw new Error("원본 파일의 소유권을 확인하지 못했어요.");
  const admin = getAdminSupabase();
  const { data, error } = await admin.storage.from(BUCKET).download(storagePath);
  if (error || !data) {
    logServerError("[storage] download failed", error?.message ?? "no data");
    throw new Error("파일을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.", { cause: error });
  }
  return new Uint8Array(await data.arrayBuffer());
}

/**
 * 원본 파일을 클라이언트가 직접 열 수 있게 signed download URL을 발급한다.
 *
 * iframe·다운로드 링크용. service-role로 만들지만 URL이 storagePath까지 잠겨있어
 * 다른 사용자 영역엔 접근 불가. (admin.ts §4-1 storage 격리.)
 *
 * TTL: 기본 1시간 — 사용자 세션 보호 + 유출 시 자연 만료의 균형.
 */
export async function createSignedReadUrl(opts: {
  ownerId: string;
  storagePath: string;
  ttlSec?: number;
  downloadName?: string;
}): Promise<string> {
  if (!isOwnedMaterialPath(opts.ownerId, opts.storagePath))
    throw new Error("원본 파일의 소유권을 확인하지 못했어요.");
  const admin = getAdminSupabase();
  const ttl = opts.ttlSec ?? 3600;
  const { data, error } = await admin.storage.from(BUCKET).createSignedUrl(opts.storagePath, ttl);
  if (error || !data) {
    logServerError("[storage] signed read URL failed", error?.message ?? "no data");
    throw new Error("파일 링크를 만들지 못했어요. 잠시 후 다시 시도해 주세요.", { cause: error });
  }
  if (!opts.downloadName) return data.signedUrl;

  // The Storage SDK double-encodes non-ASCII download names in its option.
  const url = new URL(data.signedUrl);
  url.searchParams.set("download", opts.downloadName);
  return url.href;
}

export interface SignedUploadTarget {
  /** 클라이언트가 PUT할 signed URL */
  signedUrl: string;
  /** Storage 안의 절대 경로 — finalize 라우트가 받아 download */
  storagePath: string;
  /** 미리 정해두는 material UUID — 클라이언트가 라우팅에 바로 쓸 수 있다 */
  materialId: string;
  /** 클라이언트가 Authorization header에 박을 토큰 */
  token: string;
}

/**
 * Storage에 클라이언트가 직접 PUT할 수 있는 signed upload URL을 발급한다.
 *
 * Vercel Functions는 요청 본문 4.5MB 제한이 있어 PPT·논문 같은 큰 자료는
 * `POST /api/materials`로는 못 들어온다. 그래서:
 *
 *   1) 클라이언트가 /api/materials/upload-url 호출 → 여기서 발급
 *   2) 클라이언트가 signedUrl에 직접 PUT (Vercel 함수 우회, Storage로 직접)
 *   3) 클라이언트가 /api/materials/finalize에 storagePath 넘기면 서버가 다운로드해서 파싱
 *
 * 경로 규칙: `<ownerId>/<materialId>.<ext>` — admin.ts §3 owner-prefix 격리와 동일.
 * RLS 우회 service-role을 쓰지만 path가 ownerId로 잠겨있어 다른 사용자에 침범 불가.
 */
export async function createMaterialUploadUrl(opts: {
  ownerId: string;
  filename: string;
}): Promise<SignedUploadTarget> {
  const materialId = randomUUID();
  const ext = extensionOf(opts.filename);
  const storagePath = `${opts.ownerId}/${materialId}${ext ? `.${ext}` : ""}`;

  const admin = getAdminSupabase();
  const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(storagePath);

  if (error || !data) {
    logServerError("[storage] signed upload URL failed", error?.message ?? "no data");
    throw new Error("파일 업로드를 준비하지 못했어요. 잠시 후 다시 시도해 주세요.", {
      cause: error,
    });
  }

  return {
    signedUrl: data.signedUrl,
    storagePath,
    materialId,
    token: data.token,
  };
}

/**
 * 멀티 PDF 합치기 결과 업로드 — finalize-merged 라우트가 호출.
 *
 * Storage path: `<ownerId>/<materialId>-merged.pdf` (suffix로 원본과 구분).
 * 같은 materialId로 두 번 호출되어도 upsert=true라 덮어씀 (재시도 안전).
 */
export async function uploadMergedPdf(opts: {
  ownerId: string;
  materialId: string;
  bytes: Uint8Array;
}): Promise<{ storagePath: string }> {
  const storagePath = `${opts.ownerId}/${opts.materialId}-merged.pdf`;
  const admin = getAdminSupabase();
  const { error } = await admin.storage.from(BUCKET).upload(storagePath, opts.bytes, {
    contentType: "application/pdf",
    upsert: true,
  });
  if (error) {
    logServerError("[storage] merged PDF upload failed", error.message);
    throw new Error("합친 PDF를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.", { cause: error });
  }
  return { storagePath };
}

/**
 * Storage 원본 파일 삭제. DB 행 지우기 전후 어디서든 호출 가능 (idempotent).
 * 잘못된 path가 와도 에러 throw하지 않고 false 반환 — 호출부가 DB 트랜잭션 망치지 않게.
 */
export async function deleteMaterialFile(storagePath: string, ownerId: string): Promise<boolean> {
  if (!isOwnedMaterialPath(ownerId, storagePath)) return false;
  const admin = getAdminSupabase();
  const { error } = await admin.storage.from(BUCKET).remove([storagePath]);
  if (error) {
    console.error("[storage] 파일 삭제 실패", { storagePath, error: error.message });
    return false;
  }
  return true;
}

function extensionOf(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot === -1 ? "" : filename.slice(dot + 1).toLowerCase();
}
