import { ASSIGNMENT_PDF_MAX_BYTES, type AssignmentSourceT } from "@/lib/assignment-workspace";

export async function assignmentResponse<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => null);
  if (!response.ok || !body)
    throw new Error(
      typeof body?.error === "string"
        ? body.error
        : "요청을 처리하지 못했어요. 다시 시도해 주세요.",
    );
  return body as T;
}

export interface AssignmentPdf {
  source: AssignmentSourceT;
  pageCount: number | null;
  needsReview: boolean;
}

export type AssignmentPdfWithRole = AssignmentPdf & { role: "brief" | "reading" };

export async function uploadAssignmentPdf(pdf: File) {
  if (pdf.size > ASSIGNMENT_PDF_MAX_BYTES) throw new Error("직접 첨부는 4MB까지예요.");
  const form = new FormData();
  form.set("pdf", pdf);
  return assignmentResponse<AssignmentPdf>(
    await fetch("/api/wizards/assignment/extract", { method: "POST", body: form }),
  );
}
