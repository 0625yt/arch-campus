import "server-only";
import { randomUUID } from "node:crypto";
import type { NextResponse } from "next/server";
import {
  claimPlanUsage,
  type QuotaClaim,
  type QuotaErrBody,
  type QuotaItem,
} from "@/lib/plan-quota";
import { getAdminSupabase } from "@/lib/supabase/admin";

export interface UploadQuota {
  claim: QuotaClaim | null;
  summaryJobId: string;
  quizJobId: string;
  /** False when this month's summaries are used up: the file is still saved. */
  summaryAllowed: boolean;
  /** Questions this upload may make (0 = none asked or none left). */
  questionCount: number;
}

/**
 * One upload counts as a material, plus a summary (or past-exam extraction) and any new
 * questions asked for with it. Only the material limit refuses the upload. A retry of an
 * upload that is already registered passes, so a lost response never reads as "limit reached".
 */
export async function claimUpload(input: {
  ownerId: string;
  materialId: string;
  isExam: boolean;
  requestedQuestions: number | undefined;
}): Promise<
  { ok: true; upload: UploadQuota } | { ok: false; response: NextResponse<QuotaErrBody> }
> {
  const summaryJobId = randomUUID();
  const quizJobId = randomUUID();
  const questions = input.isExam ? 0 : (input.requestedQuestions ?? 0);
  const items: QuotaItem[] = [
    { meter: "material" },
    { meter: "summary", jobId: input.isExam ? quizJobId : summaryJobId, partial: true },
    ...(questions > 0
      ? [{ meter: "question" as const, units: questions, jobId: quizJobId, partial: true }]
      : []),
  ];
  const quota = await claimPlanUsage(input.ownerId, items);
  if (!quota.ok) {
    const { data } = await getAdminSupabase()
      .from("materials")
      .select("id")
      .eq("owner_id", input.ownerId)
      .eq("id", input.materialId)
      .maybeSingle();
    if (!data) return quota;
    return {
      ok: true,
      upload: {
        claim: null,
        summaryJobId,
        quizJobId,
        summaryAllowed: false,
        questionCount: 0,
      },
    };
  }
  return {
    ok: true,
    upload: {
      claim: quota.claim,
      summaryJobId,
      quizJobId,
      summaryAllowed: quota.claim.granted("summary") > 0,
      questionCount: questions > 0 ? quota.claim.granted("question") : 0,
    },
  };
}
