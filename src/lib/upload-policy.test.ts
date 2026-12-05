import { describe, expect, it } from "vitest";
import {
  isOwnedMaterialPath,
  MATERIAL_EXTENSIONS,
  MAX_UPLOAD_BYTES,
  validateMaterialUpload,
} from "./upload-policy";

describe("upload policy", () => {
  it.each([
    "owner/../other/file.pdf",
    "owner/%2e%2e/file.pdf",
    "owner/sub/file.pdf",
    "owner//file.pdf",
    "owner/file.pdf?x",
    "owner/..",
    "other/file.pdf",
    "owner/file\n.pdf",
  ])("denies a noncanonical or foreign Storage path: %s", (path) => {
    expect(isOwnedMaterialPath("owner", path)).toBe(false);
  });
  it("keeps canonical old Korean names and generated original/merged paths readable", () => {
    for (const path of ["owner/한글 자료.pdf", "owner/file-merged.pdf", "owner/a..pdf"])
      expect(isOwnedMaterialPath("owner", path)).toBe(true);
  });
  it.each([...MATERIAL_EXTENSIONS])(
    "accepts %s including uppercase extensions and Korean filenames",
    (extension) => {
      expect(
        validateMaterialUpload({ name: `UX프로그래밍 강의.${extension.toUpperCase()}`, size: 10 }),
      ).toBeNull();
    },
  );
  it.each(["hwp", "hwpx", "ppt", "doc", "xls", "exe", "zip"])(
    "rejects unsupported %s before upload",
    (extension) => {
      expect(validateMaterialUpload({ name: `강의.${extension}`, size: 10 })).toContain("변환");
    },
  );
  it("accepts the size limit and rejects files above it", () => {
    expect(validateMaterialUpload({ name: "강의.pdf", size: MAX_UPLOAD_BYTES })).toBeNull();
    expect(validateMaterialUpload({ name: "강의.pdf", size: MAX_UPLOAD_BYTES + 1 })).toContain(
      "60MB",
    );
  });
  it("rejects empty files", () => {
    expect(validateMaterialUpload({ name: "강의.pdf", size: 0 })).toContain("내용이 없는");
  });
});
