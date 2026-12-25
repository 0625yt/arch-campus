import "server-only";
import { randomUUID } from "node:crypto";
import type { NextResponse } from "next/server";
import { getExamProfile } from "@/lib/data/course-exams";
import {
  claimPlanUsage,
  type QuotaClaim,
  type QuotaErrBody,
  type QuotaItem,
} from "@/lib/plan-quota";
import {
  allocateKindCounts,
  type KindCounts,
  QUIZ_KINDS,
  resolveQuizComposition,
} from "@/lib/quiz-composition";
import { logServerError } from "@/lib/server-log";
import { getAdminSupabase } from "@/lib/supabase/admin";

export interface UploadQuota {
  claim: QuotaClaim | null;
  summaryJobId: string;
  quizJobId: string;
  /** False when this month's summaries are used up or the student's own AI makes it: the file is still saved. */
  summaryAllowed: boolean;
  /** Questions this upload may make (0 = none asked or none left). */
  questionCount: number;
  /** Exact split of questionCount from the course's saved composition, or null. */
  kindCounts: KindCounts | null;
}

/** The course's saved composition decides how many questions an upload makes, not the request. */
async function savedKindCounts(ownerId: string, courseId: string | undefined) {
  if (!courseId) return null;
  try {
    const saved = (await getExamProfile(ownerId, courseId))?.questionComposition;
    const composition = saved ? resolveQuizComposition(saved) : null;
    return composition?.ok ? composition.counts : null;
  } catch (error) {
    logServerError("[upload-quota] composition read failed", error);
    return null;
  }
}

/**
 * One upload counts as a material, plus a summary (or past-exam extraction) and any new
 * questions asked for with it. Only the material limit refuses the upload. A retry of an
 * upload that is already registered passes, so a lost response never reads as "limit reached".
 */
export async function claimUpload(input: {
  ownerId: string;
  materialId: string;
  courseId: string | undefined;
  isExam: boolean;
  requestedQuestions: number | undefined;
  /** The student's own AI writes the summary, so none is counted or made here. */
  ownAiSummary?: boolean;
}): Promise<
  { ok: true; upload: UploadQuota } | { ok: false; response: NextResponse<QuotaErrBody> }
> {
  const ownAiSummary = !input.isExam && input.ownAiSummary === true;
  const summaryJobId = randomUUID();
  const quizJobId = randomUUID();
  const requested = input.isExam ? 0 : (input.requestedQuestions ?? 0);
  const savedCounts = requested > 0 ? await savedKindCounts(input.ownerId, input.courseId) : null;
  const questions = savedCounts
    ? QUIZ_KINDS.reduce((sum, kind) => sum + savedCounts[kind], 0)
    : requested;
  const items: QuotaItem[] = [
    { meter: "material" },
    ...(ownAiSummary
      ? []
      : [
          {
            meter: "summary" as const,
            jobId: input.isExam ? quizJobId : summaryJobId,
            partial: true,
          },
        ]),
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
        kindCounts: null,
      },
    };
  }
  const questionCount = questions > 0 ? quota.claim.granted("question") : 0;
  return {
    ok: true,
    upload: {
      claim: quota.claim,
      summaryJobId,
      quizJobId,
      summaryAllowed: !ownAiSummary && quota.claim.granted("summary") > 0,
      questionCount,
      kindCounts:
        savedCounts && questionCount > 0 ? allocateKindCounts(savedCounts, questionCount) : null,
    },
  };
}
