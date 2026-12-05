import type { AssignmentTableT, WizardSourceReferenceT } from "@/lib/schemas";

export interface AssignmentPart {
  id: number;
  heading: string;
  text?: string;
  references?: WizardSourceReferenceT[];
  table?: AssignmentTableT | null;
}
export interface AssignmentSlide extends AssignmentPart {
  points: string[];
  rehearsalNote: string;
  seconds: number;
}

export function assignmentFilename(title: string, extension: "docx" | "pptx") {
  const name =
    title
      .replace(/[^\p{L}\p{N} _-]/gu, "")
      .slice(0, 64)
      .trim() || "과제";
  return `${name}-초안.${extension}`;
}

export function referenceLabel(reference: WizardSourceReferenceT) {
  return `[${reference.sourceId}] ${reference.title ?? "연결 자료"}${reference.page ? ` · ${reference.page}쪽` : ""}`;
}

export function downloadAssignment(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function assignmentKoreanFont() {
  return typeof navigator !== "undefined" && /Mac/.test(navigator.platform)
    ? "Apple SD Gothic Neo"
    : "Malgun Gothic";
}
