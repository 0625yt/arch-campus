import { NextResponse } from "next/server";
import { ExamStorageError } from "@/lib/data/course-exams";
import { ProviderBillingError } from "@/lib/llm-efficiency";
export const examHeaders = { "Cache-Control": "private, no-store" };
export const examFail = (error: string, status: number) =>
  NextResponse.json({ ok: false, error }, { status, headers: examHeaders });
export function examFailure(e: unknown) {
  if (e instanceof ProviderBillingError) return examFail(e.message, 502);
  return e instanceof ExamStorageError
    ? examFail(e.message, e.status)
    : examFail("시험 설정을 처리하지 못했어요.", 503);
}
