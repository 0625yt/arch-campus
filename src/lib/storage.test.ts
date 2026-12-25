import { expect, it, vi } from "vitest";

const admin = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/admin", () => ({ getAdminSupabase: admin }));

import {
  assertRegistrableUploads,
  createSignedReadUrl,
  deleteMaterialFile,
  downloadMaterialFile,
  UploadExpiredError,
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

it("refuses to register a file cleanup may already have listed", async () => {
  const days = (n: number) => new Date(Date.now() - n * 24 * 60 * 60 * 1000).toISOString();
  const info = vi.fn();
  admin.mockReturnValue({ storage: { from: () => ({ info }) } });
  info.mockResolvedValueOnce({ data: { createdAt: days(5.9) }, error: null });
  await expect(assertRegistrableUploads(["o/a.pdf"])).resolves.toBeUndefined();
  info.mockResolvedValueOnce({ data: null, error: new Error("not found") });
  await expect(assertRegistrableUploads(["o/a.pdf"])).resolves.toBeUndefined();
  info
    .mockResolvedValueOnce({ data: { createdAt: days(0) }, error: null })
    .mockResolvedValueOnce({ data: { createdAt: days(6.1) }, error: null });
  await expect(assertRegistrableUploads(["o/a.pdf", "o/b.pdf"])).rejects.toThrow(
    UploadExpiredError,
  );
});
