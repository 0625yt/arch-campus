import "server-only";
import { getAdminSupabase } from "@/lib/supabase/admin";

/**
 * Storage one account may keep (materials plus recordings waiting to be transcribed).
 * 2GB holds about 400 typical 5MB lecture PDFs: a student who uploads every lecture of six
 * courses (about 90 files a semester) fills it in about four semesters. It costs about $0.04 a
 * month at Supabase's storage overage price. Per-plan quotas come with billing.
 */
export const DEFAULT_STORAGE_QUOTA_MB = 2048;

export function readStorageQuotaBytes(raw = process.env.STORAGE_QUOTA_MB): number {
  const fallback = DEFAULT_STORAGE_QUOTA_MB * 1024 * 1024;
  if (!raw?.trim()) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 1 || parsed > 1_000_000) return fallback;
  return Math.floor(parsed * 1024 * 1024);
}

export function formatStorageSize(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(1).replace(/\.0$/, "")}GB`;
  return `${Math.max(0, Math.round(mb))}MB`;
}

/** Thrown when a file would not fit, or the total could not be checked. Carries the HTTP status. */
export class StorageQuotaError extends Error {
  readonly status: 413 | 503;
  constructor(message: string, status: 413 | 503) {
    super(message);
    this.name = "StorageQuotaError";
    this.status = status;
  }
}

export function storageQuotaMessage(usedBytes: number, quotaBytes: number): string {
  return `저장 공간 ${formatStorageSize(quotaBytes)} 중 ${formatStorageSize(usedBytes)}를 쓰고 있어서 이 파일을 더 올릴 수 없어요. 안 쓰는 자료를 지운 뒤 다시 올려 주세요.`;
}

export async function getOwnerStorageBytes(ownerId: string): Promise<number> {
  const { data, error } = await getAdminSupabase().rpc("owner_storage_bytes", {
    p_owner_id: ownerId,
  });
  if (error) {
    throw new StorageQuotaError("저장 공간을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.", 503);
  }
  return Number(data) || 0;
}

/**
 * Refuses a new file that would take the account past its quota. Fails closed: if the
 * total cannot be read, the upload waits rather than going unchecked.
 */
export async function assertStorageQuota(ownerId: string, incomingBytes: number): Promise<void> {
  const quota = readStorageQuotaBytes();
  const used = await getOwnerStorageBytes(ownerId);
  if (used + Math.max(0, incomingBytes) > quota) {
    throw new StorageQuotaError(storageQuotaMessage(used, quota), 413);
  }
}
