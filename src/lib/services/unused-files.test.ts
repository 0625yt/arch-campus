import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), remove: vi.fn(), audit: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/audit", () => ({ recordAudit: mocks.audit }));
vi.mock("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => ({
    rpc: mocks.rpc,
    storage: { from: () => ({ remove: mocks.remove }) },
  }),
}));

import { removeUnusedMaterialFiles, unusedFileCleanupEnabled } from "./unused-files";

const file = (name: string, size_bytes = 10) => ({ name, size_bytes, uploaded_at: "" });

describe("unused file cleanup", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("UNUSED_FILE_CLEANUP", "on");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("is off unless the switch says exactly on", async () => {
    for (const value of ["", "off", "true", "1"])
      expect(unusedFileCleanupEnabled(value)).toBe(false);
    vi.stubEnv("UNUSED_FILE_CLEANUP", "");
    expect(await removeUnusedMaterialFiles()).toBe(0);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("removes nothing when the lookup fails or finds nothing", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202" } });
    expect(await removeUnusedMaterialFiles()).toBe(0);
    mocks.rpc.mockResolvedValueOnce({ data: [], error: null });
    expect(await removeUnusedMaterialFiles()).toBe(0);
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it("removes exactly the listed files and audits only what Storage removed", async () => {
    mocks.rpc.mockResolvedValue({
      data: [file("a/1.pdf"), file("a/2.pdf", 5), file("b/3.pdf")],
      error: null,
    });
    mocks.remove.mockResolvedValue({
      data: [{ name: "a/1.pdf" }, { name: "a/2.pdf" }],
      error: null,
    });
    expect(await removeUnusedMaterialFiles()).toBe(2);
    expect(mocks.remove).toHaveBeenCalledWith(["a/1.pdf", "a/2.pdf", "b/3.pdf"]);
    expect(mocks.audit).toHaveBeenCalledOnce();
    expect(mocks.audit.mock.calls[0][0]).toMatchObject({
      targetId: "a",
      metadata: { files: ["1.pdf", "2.pdf"], bytes: 15 },
    });
  });
});
