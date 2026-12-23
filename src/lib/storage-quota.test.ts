import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ getAdminSupabase: () => ({ rpc: mocks.rpc }) }));

import {
  assertStorageQuota,
  formatStorageSize,
  readStorageQuotaBytes,
  StorageQuotaError,
} from "./storage-quota";

const MB = 1024 * 1024;

describe("계정별 저장 용량 한도", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it("기본 2GB, 환경변수(MB)로 바꾸고 잘못된 값은 기본값", () => {
    expect(readStorageQuotaBytes(undefined)).toBe(2048 * MB);
    expect(readStorageQuotaBytes("500")).toBe(500 * MB);
    expect(readStorageQuotaBytes("0")).toBe(2048 * MB);
    expect(readStorageQuotaBytes("abc")).toBe(2048 * MB);
  });

  it("크기를 GB·MB로 짧게 보여 준다", () => {
    expect(formatStorageSize(2048 * MB)).toBe("2GB");
    expect(formatStorageSize(1.95 * 1024 * MB)).toBe("1.9GB");
    expect(formatStorageSize(12.4 * MB)).toBe("12MB");
  });

  it("남은 공간에 들어가면 통과하고, 넘치면 413으로 막는다", async () => {
    vi.stubEnv("STORAGE_QUOTA_MB", "100");
    mocks.rpc.mockResolvedValue({ data: String(90 * MB), error: null });
    await expect(assertStorageQuota("u", 10 * MB)).resolves.toBeUndefined();
    expect(mocks.rpc).toHaveBeenCalledWith("owner_storage_bytes", { p_owner_id: "u" });

    const error = await assertStorageQuota("u", 10 * MB + 1).catch((e) => e);
    expect(error).toBeInstanceOf(StorageQuotaError);
    expect(error.status).toBe(413);
    expect(error.message).toContain("100MB 중 90MB");
  });

  it("합계를 못 읽으면 확인 없이 올리지 않고 503", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "down" } });
    const error = await assertStorageQuota("u", 1).catch((e) => e);
    expect(error).toBeInstanceOf(StorageQuotaError);
    expect(error.status).toBe(503);
  });
});
