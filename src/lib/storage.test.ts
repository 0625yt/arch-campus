import { expect, it, vi } from "vitest";

const admin = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/admin", () => ({ getAdminSupabase: admin }));

import { createSignedReadUrl, deleteMaterialFile, downloadMaterialFile } from "./storage";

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
