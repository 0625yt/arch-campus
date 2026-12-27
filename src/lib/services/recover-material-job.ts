import { logServerError } from "@/lib/server-log";
import "server-only";
import { AI_RESERVE_USD } from "@/lib/ai-budget";
import { reserveMonthlyAiBudget } from "@/lib/data/ai-usage";
import { apiConsentMissing } from "@/lib/data/consent";
import { getExamProfile } from "@/lib/data/course-exams";
import {
  type JobView,
  markJobDone,
  markJobError,
  markJobRunning,
  recordJobCheckpoint,
} from "@/lib/data/jobs";
import { STYLE_ORDER, type SummaryStyle } from "@/lib/material-policy";
import { ExactKindCounts, resolveQuizComposition } from "@/lib/quiz-composition";
import { runCourseExamJob } from "@/lib/services/course-exam";
import { runExamExtract } from "@/lib/services/exam-extract";
import { runQuizGeneration } from "@/lib/services/quiz";
import { finishWithoutSummary, readSkipSummary } from "@/lib/services/skip-summary";
import { runSummarize } from "@/lib/services/summarize";
import { studentMessage } from "@/lib/student-error";
import { readSummaryScope } from "@/lib/summary-scope";
import { getAdminSupabase } from "@/lib/supabase/admin";

const DIFFICULTIES = ["쉬움", "보통", "어려움"] as const;
const KINDS = ["multiple-choice", "short-answer", "essay"] as const;

function stringsFrom(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

/** stale로 판정되어 retry_count=1로 선점된 요약·문제 작업을 저장 입력으로 재구성한다. */
export async function runRecoveredMaterialJob(job: JobView): Promise<void> {
  // Recovered jobs resend stored material to AI, so they need the owner's current consent too.
  if (await apiConsentMissing(job.ownerId)) {
    await markJobError({
      jobId: job.id,
      ownerId: job.ownerId,
      retryCount: job.retryCount,
      errorMessage: "약관과 개인정보 처리방침에 동의한 뒤 다시 시도해 주세요.",
    }).catch(() => undefined);
    return;
  }
  if (job.tool === "quiz" && job.inputParams.courseExamProfile) {
    await runCourseExamJob(job);
    return;
  }
  const execution = { jobId: job.id, ownerId: job.ownerId, retryCount: job.retryCount };
  try {
    // 실행권 없는 중복 콜백은 예약과 AI 호출을 모두 건너뛴다.
    if (!(await markJobRunning(execution))) return;
    if (
      !(await recordJobCheckpoint({
        ...execution,
        stage: "rebuilding-input",
        progress: 25,
        message: "저장된 입력으로 작업을 복구하고 있어요.",
      }))
    )
      return;
    if (!job.materialId) throw new Error("재시도할 자료 정보가 없어요.");

    const admin = getAdminSupabase();
    const extraIds = job.tool === "quiz" ? stringsFrom(job.inputParams.extraMaterialIds) : [];
    const materialIds = Array.from(new Set([job.materialId, ...extraIds]));
    const { data, error } = await admin
      .from("materials")
      .select("id, course_id, title, type, full_text, page_count, mime_type, storage_path")
      .eq("owner_id", job.ownerId)
      .in("id", materialIds);
    if (error || !data) throw new Error("재시도할 자료를 불러오지 못했어요.");
    const primary = data.find((item) => item.id === job.materialId);
    if (!primary?.full_text?.trim()) throw new Error("재시도할 자료 본문이 비어 있어요.");

    // The student's own AI makes this summary, or this month's summaries were used up at upload:
    // the text is saved and nothing else runs.
    const skipSummary =
      job.tool === "summarize" ? readSkipSummary(job.inputParams.skipSummary) : null;
    if (skipSummary) {
      await finishWithoutSummary({ ...execution, reason: skipSummary });
      return;
    }

    // The initial upload already reserved budget; only automatic retries reserve again.
    const reservation =
      job.retryCount > 0
        ? await reserveMonthlyAiBudget({
            ownerId: job.ownerId,
            reserveUsd:
              job.tool !== "quiz"
                ? AI_RESERVE_USD.summary
                : primary.type === "exam"
                  ? AI_RESERVE_USD.exam
                  : AI_RESERVE_USD.quiz,
          })
        : { allowed: true };
    if (!reservation.allowed) {
      await markJobError({
        ...execution,
        errorMessage: "월간 AI 사용 한도에 도달해 자동 재시도를 멈췄어요.",
      });
      return;
    }

    if (job.tool === "quiz" && primary.type === "exam") {
      await recordJobCheckpoint({
        ...execution,
        stage: "extracting-exam",
        progress: 45,
        message: "원문 기출문제를 가져오고 있어요.",
      });
      const extracted = await runExamExtract({
        ownerId: job.ownerId,
        materialId: primary.id,
        courseId: primary.course_id,
        title: primary.title,
        fullText: primary.full_text,
        sanitizedText: primary.full_text,
        pageCount: primary.page_count,
        jobExecution: { id: job.id, retryCount: job.retryCount },
      });
      if (!extracted.ok) throw new Error(extracted.error);
      if (!extracted.quizId)
        throw new Error("자료에서 기출문제를 찾지 못했어요. 자료 종류와 본문을 확인해주세요.");
      await markJobDone({
        ...execution,
        result: { quizId: extracted.quizId, extracted: extracted.result },
        modelId: extracted.modelId,
        usage: extracted.usage,
        costUsd: extracted.costUsd,
      });
      return;
    }
    if (job.tool === "summarize") {
      if (
        !(await recordJobCheckpoint({
          ...execution,
          stage: "generating-summary",
          progress: 45,
        }))
      )
        return;
      const styles = stringsFrom(job.inputParams.styles).filter((style): style is SummaryStyle =>
        (STYLE_ORDER as readonly string[]).includes(style),
      );
      const result = await runSummarize({
        jobExecution: execution,
        ownerId: job.ownerId,
        materialId: primary.id,
        title: primary.title,
        type: primary.type,
        fullText: primary.full_text,
        sanitizedText: primary.full_text,
        pageCount: primary.page_count,
        parserWarnings: [],
        originalFile:
          primary.storage_path && primary.mime_type
            ? { storagePath: primary.storage_path, mimeType: primary.mime_type }
            : null,
        styles,
        summaryScope: readSummaryScope(job.inputParams.summaryScope),
        intentNote:
          typeof job.inputParams.intentNote === "string" ? job.inputParams.intentNote : undefined,
      });
      if (!result.ok) throw new Error(result.error);
      return;
    }

    const difficulty = DIFFICULTIES.includes(
      job.inputParams.difficulty as (typeof DIFFICULTIES)[number],
    )
      ? (job.inputParams.difficulty as (typeof DIFFICULTIES)[number])
      : "보통";
    const requestedCount =
      typeof job.inputParams.count === "number"
        ? Math.max(1, Math.min(50, Math.trunc(job.inputParams.count)))
        : 10;
    const kinds = stringsFrom(job.inputParams.kinds).filter(
      (kind): kind is (typeof KINDS)[number] => (KINDS as readonly string[]).includes(kind),
    );
    const materialsInOrder = [primary, ...data.filter((item) => item.id !== primary.id)];
    if (
      !(await recordJobCheckpoint({
        ...execution,
        stage: "generating-quiz",
        progress: 45,
      }))
    )
      return;
    const savedProfile = primary.course_id
      ? await getExamProfile(
          job.ownerId,
          primary.course_id,
          typeof job.inputParams.examId === "string" ? job.inputParams.examId : null,
        )
      : null;
    const persisted = job.inputParams.kindCounts
      ? ExactKindCounts.parse(job.inputParams.kindCounts)
      : undefined;
    // An explicit snapshot, including null for opt-out, wins over later preference changes.
    const useDefaults = !Object.hasOwn(job.inputParams, "kindCounts");
    const composition =
      useDefaults && savedProfile?.questionComposition
        ? resolveQuizComposition(savedProfile.questionComposition)
        : null;
    if (composition && !composition.ok) throw new Error(composition.error);
    const result = await runQuizGeneration({
      jobExecution: execution,
      ownerId: job.ownerId,
      courseId: primary.course_id,
      materials: materialsInOrder.map((item) => ({
        materialId: item.id,
        title: item.title,
        type: item.type,
        fullText: item.full_text ?? "",
        pageCount: item.page_count,
        mimeType: item.mime_type,
      })),
      parserWarnings: [],
      difficulty,
      requestedCount: composition?.ok ? composition.total : requestedCount,
      kinds: composition?.ok ? composition.kinds : kinds,
      kindCounts: persisted ?? (composition?.ok ? composition.counts : undefined),
      scope: typeof job.inputParams.scope === "string" ? job.inputParams.scope : "",
      intentNote: typeof job.inputParams.intentNote === "string" ? job.inputParams.intentNote : "",
      style: job.inputParams.style === "paper" ? "paper" : "classic",
      paperMode:
        job.inputParams.paperMode === "weak" || job.inputParams.paperMode === "new"
          ? job.inputParams.paperMode
          : "mix",
      examInstruction:
        typeof job.inputParams.examInstruction === "string"
          ? job.inputParams.examInstruction
          : (savedProfile?.defaultRequest ?? ""),
    });
    if (!result.ok) throw new Error(result.error);
  } catch (error) {
    logServerError("[recover-material-job] retry failed", error);
    await markJobError({
      ...execution,
      errorMessage: studentMessage(error, "자동 재시도에 실패했어요. 다시 시도해 주세요."),
    });
  }
}
