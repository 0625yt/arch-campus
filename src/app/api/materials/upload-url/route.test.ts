import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  limit: vi.fn(),
  quota: vi.fn(),
  create: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({
  getOwnerId: async () => "owner-1",
  UnauthorizedError: class extends Error {},
}));
vi.mock("@/lib/data/consent", () => ({ apiConsentMissing: async () => false }));
vi.mock("@/lib/data/operation-incidents", () => ({ recordUploadFailure: vi.fn() }));
vi.mock("@/lib/ratelimit", () => ({ checkRateLimit: mocks.limit }));
vi.mock("@/lib/storage", () => ({ createMaterialUploadUrl: mocks.create }));
vi.mock("@/lib/storage-quota", async (original) => ({
  ...(await original<typeof import("@/lib/storage-quota")>()),
  assertStorageQuota: mocks.quota,
}));

import { StorageQuotaError } from "@/lib/storage-quota";
import { POST } from "./route";

function request(body: unknown) {
  return new Request("http://localhost/api/materials/upload-url", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/materials/upload-url 저장 용량", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.limit.mockResolvedValue({ success: true, headers: {} });
    mocks.quota.mockResolvedValue(undefined);
    mocks.create.mockResolvedValue({
      signedUrl: "https://storage/x",
      storagePath: "owner-1/m.pdf",
      materialId: "m",
      token: "t",
    });
  });

  it("업로드 주소 발급을 계정별로 따로 세고, 합치기 전체 크기로 용량을 확인한다", async () => {
    const response = await POST(request({ filename: "a.pdf", size: 1_000, batchSize: 9_000 }));
    expect(response.status).toBe(200);
    expect(mocks.limit).toHaveBeenCalledWith("upload", "upload-url:owner-1");
    expect(mocks.quota).toHaveBeenCalledWith("owner-1", 9_000);
  });

  it("크기를 안 보내면 파일 한 개 최대 크기로 본다", async () => {
    await POST(request({ filename: "a.pdf" }));
    expect(mocks.quota).toHaveBeenCalledWith("owner-1", 60 * 1024 * 1024);
  });

  it("용량이 넘치면 주소를 만들지 않고 413", async () => {
    mocks.quota.mockRejectedValue(new StorageQuotaError("저장 공간이 모자라요", 413));
    const response = await POST(request({ filename: "a.pdf", size: 1_000 }));
    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({ ok: false, error: "저장 공간이 모자라요" });
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("발급 횟수를 넘기면 429", async () => {
    mocks.limit.mockResolvedValue({ success: false, headers: { "Retry-After": "60" } });
    const response = await POST(request({ filename: "a.pdf", size: 1_000 }));
    expect(response.status).toBe(429);
    expect(mocks.quota).not.toHaveBeenCalled();
  });
});
