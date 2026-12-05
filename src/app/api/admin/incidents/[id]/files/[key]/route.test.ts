import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  allowed: vi.fn(),
  db: vi.fn(),
  sign: vi.fn(),
  audit: vi.fn(),
  mfa: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ DEV_FALLBACK_USER_ID: "dev", tryGetOwnerId: mocks.user }));
vi.mock("@/lib/auth/admin", () => ({ isAdminUserId: mocks.allowed }));
vi.mock("@/lib/auth/admin-assurance", () => ({
  hasAdminMfa: mocks.mfa,
  adminSecuritySettings: "/dashboard/settings/security",
}));
vi.mock("@/lib/supabase/admin", () => ({ getAdminSupabase: mocks.db }));
vi.mock("@/lib/storage", () => ({ createSignedReadUrl: mocks.sign }));
vi.mock("@/lib/audit", () => ({ pickRequestContext: () => ({}), recordAudit: mocks.audit }));

import { GET } from "./route";

const admin = "10000000-0000-4000-8000-000000000001";
const owner = "10000000-0000-4000-8000-000000000002";
const id = "20000000-0000-4000-8000-000000000001";
const materialId = "20000000-0000-4000-8000-000000000002";
const storagePath = `${owner}/test.pdf`;
const original = { storagePath, materialId, filename: "원본.pdf" };
const signed = "https://storage.example.test/signed?download=1";

function request(path = storagePath) {
  const key = createHash("sha256").update(path).digest("hex");
  return GET(new Request("https://example.test"), { params: Promise.resolve({ id, key }) });
}

function setupIncident(files: Array<typeof original>, material: { id: string } | null) {
  const table = (data: unknown) => ({
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data, error: null }),
  });
  const logs = table({ id, owner_id: owner, source_files: files });
  const materials = table(material);
  mocks.db.mockReturnValue({ from: (name: string) => (name === "materials" ? materials : logs) });
  return { logs, materials };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.allowed.mockReturnValue(true);
  mocks.user.mockResolvedValue(admin);
  mocks.sign.mockResolvedValue(signed);
  mocks.audit.mockResolvedValue(true);
  mocks.mfa.mockResolvedValue(true);
});

describe("incident original download", () => {
  it.each([null, "dev", owner])(
    "blocks non-admin session %s before loading incident",
    async (user) => {
      mocks.user.mockResolvedValue(user);
      mocks.allowed.mockReturnValue(false);
      expect((await request()).status).toBe(404);
      expect(mocks.db).not.toHaveBeenCalled();
    },
  );

  it("audits and signs only the original linked to the incident", async () => {
    const { logs, materials } = setupIncident([original], { id: materialId });
    const response = await request();
    expect(logs.eq).toHaveBeenCalledWith("id", id);
    expect(materials.eq.mock.calls).toEqual([
      ["id", materialId],
      ["owner_id", owner],
    ]);
    expect(mocks.sign).toHaveBeenCalledWith({
      ownerId: owner,
      storagePath,
      ttlSec: 60,
      downloadName: "원본.pdf",
    });
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({ ownerId: admin, action: "material.download", targetId: id }),
    );
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(signed);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("requires a verified second factor before looking up the file", async () => {
    mocks.mfa.mockResolvedValue(false);
    const response = await request();
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(
      "https://example.test/dashboard/settings/security",
    );
    expect(mocks.db).not.toHaveBeenCalled();
    expect(mocks.sign).not.toHaveBeenCalled();
  });

  it("does not return a signed URL when the audit record cannot be saved", async () => {
    setupIncident([original], { id: materialId });
    mocks.audit.mockResolvedValue(false);
    const response = await request();
    expect(response.status).toBe(503);
    expect(response.headers.get("location")).toBeNull();
  });

  it("refuses an unrelated file, a foreign path and a deleted material", async () => {
    const foreignPath = `${admin}/foreign.pdf`;
    setupIncident([original, { ...original, storagePath: foreignPath }], null);
    expect((await request(`${owner}/unrelated.pdf`)).status).toBe(404);
    expect((await request(foreignPath)).status).toBe(404);
    expect((await request()).status).toBe(404);
    expect(mocks.sign).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });
});
