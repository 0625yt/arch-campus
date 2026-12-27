import { beforeEach, describe, expect, it, vi } from "vitest";

const admin = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/admin", () => ({ getAdminSupabase: admin }));

import {
  assertRegistrableUploads,
  createSignedReadUrl,
  deleteMaterialFile,
  downloadMaterialFile,
} from "./storage";

it("does not read, sign or delete a foreign object even from an owner-scoped forged row", async () => {
  const path = "owner/../other/private.pdf";
  await expect(downloadMaterialFile(path, "owner")).rejects.toThrow("소유권");
  await expect(
    createSignedReadUrl({ storagePath: "other/private.pdf", ownerId: "owner" }),
  ).rejects.toThrow("소유권");
  expect(await deleteMaterialFile("other/private.pdf", "owner")).toBe(false);
  expect(admin).not.toHaveBeenCalled();
});

it("keeps the signed token and encodes the attachment name exactly once", async () => {
  const sign = vi.fn().mockResolvedValue({
    data: { signedUrl: "https://example.test/object/sign/materials/owner/file.pdf?token=a.b_c-d" },
    error: null,
  });
  admin.mockReturnValue({ storage: { from: () => ({ createSignedUrl: sign }) } });
  const url = new URL(
    await createSignedReadUrl({
      storagePath: "owner/file.pdf",
      ownerId: "owner",
      downloadName: "손상 원본 & 예시.pdf",
      ttlSec: 60,
    }),
  );
  expect(sign).toHaveBeenCalledWith("owner/file.pdf", 60);
  expect(url.searchParams.get("download")).toBe("손상 원본 & 예시.pdf");
  expect(url.searchParams.get("token")).toBe("a.b_c-d");
});

describe("registering an uploaded file", () => {
  const list = vi.fn();
  const row = vi.fn();
  const days = (n: number, name = "a.pdf") => ({
    data: [
      { name: "a.pdf.bak", created_at: new Date(0).toISOString() },
      { name, created_at: new Date(Date.now() - n * 24 * 60 * 60 * 1000).toISOString() },
    ],
    error: null,
  });
  const check = (...paths: string[]) =>
    assertRegistrableUploads({ ownerId: "o", materialId: "m", paths });
  beforeEach(() => {
    list.mockReset();
    row.mockReset().mockResolvedValue({ data: null, error: null });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const query = { select: () => query, eq: () => query, maybeSingle: row };
    admin.mockReturnValue({ storage: { from: () => ({ list }) }, from: () => query });
  });

  it("accepts a recent file and refuses one cleanup may already have listed", async () => {
    list.mockResolvedValueOnce(days(5.9));
    await expect(check("o/a.pdf")).resolves.toBeUndefined();
    list.mockResolvedValueOnce(days(0)).mockResolvedValueOnce(days(6.1, "b.pdf"));
    await expect(check("o/a.pdf", "o/b.pdf")).rejects.toMatchObject({ status: 410 });
  });
  it("refuses when the age is unknown: retry on an outage, upload again when it is gone", async () => {
    list.mockResolvedValueOnce({ data: null, error: new Error("down") });
    await expect(check("o/a.pdf")).rejects.toMatchObject({ status: 503 });
    list.mockResolvedValueOnce({ data: [], error: null });
    await expect(check("o/a.pdf")).rejects.toMatchObject({ status: 410 });
  });
  it("lets a repeat of a finished registration through at any age", async () => {
    list.mockResolvedValueOnce(days(30));
    row.mockResolvedValueOnce({ data: { id: "m" }, error: null });
    await expect(check("o/a.pdf")).resolves.toBeUndefined();
  });
});
