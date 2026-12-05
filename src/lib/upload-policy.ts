export const MAX_UPLOAD_BYTES = 60 * 1024 * 1024;
/** Storage objects are generated directly below the authenticated owner's directory. */
export function isOwnedMaterialPath(ownerId: string, path: string): boolean {
  if (!path.startsWith(`${ownerId}/`)) return false;
  const name = path.slice(ownerId.length + 1);
  return (
    !!name &&
    name !== "." &&
    name !== ".." &&
    !/[/\\%?#]/u.test(name) &&
    !Array.from(name).some((c) => c.charCodeAt(0) < 32)
  );
}
export const MATERIAL_EXTENSIONS = new Set([
  "pdf",
  "docx",
  "pptx",
  "xlsx",
  "xlsm",
  "txt",
  "md",
  "jpg",
  "jpeg",
  "png",
  "webp",
  "gif",
  "heic",
]);

export function validateMaterialUpload(file: { name: string; size?: number }): string | null {
  const extension = file.name.toLowerCase().split(".").pop() ?? "";
  if (!MATERIAL_EXTENSIONS.has(extension)) {
    return "PDF, DOCX, PPTX, XLSX, TXT, MD 또는 이미지 파일을 선택해 주세요. 구형 Office·HWP는 PDF로 변환해 주세요.";
  }
  if (file.size !== undefined) {
    if (file.size <= 0) return "내용이 없는 파일은 올릴 수 없어요.";
    if (file.size > MAX_UPLOAD_BYTES) return "파일은 60MB까지 올릴 수 있어요.";
  }
  return null;
}
