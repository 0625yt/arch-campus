import { NextResponse } from "next/server";
import { z } from "zod";
import { AI_RESERVE_USD } from "@/lib/ai-budget";
import { getOwnerId, UnauthorizedError } from "@/lib/auth";
import { getAttemptResults } from "@/lib/data/attempts";
import { ensureReviewCards } from "@/lib/data/reviews";
import { ProviderBillingError } from "@/lib/llm-efficiency";
import {
  isBarePastOx,
  pastExamAnswerKeys,
  pastExamCorrect,
  pastWrittenReference,
} from "@/lib/past-exam";
import { pastExamProgress } from "@/lib/past-exam-progress";
import { guardRateLimit } from "@/lib/ratelimit";
import { ExamExtractedQuestion, type QuizQuestionT } from "@/lib/schemas";
import { type GradedResult, gradeQuiz } from "@/lib/services/grade-quiz";
import { gradeWithLlmAssist } from "@/lib/services/grade-quiz-llm";
import { savePastAttempt } from "@/lib/services/save-past-attempt";
import { getAdminSupabase } from "@/lib/supabase/admin";
export const runtime = "nodejs";
export const maxDuration = 120;
const Body = z.object({
  attemptId: z.uuid(),
  questionId: z.number().int().positive(),
  response: z.string().trim().min(1).max(4000),
  selfAssessment: z.boolean().optional(),
});
async function load(id: string) {
  const ownerId = await getOwnerId();
  const db = getAdminSupabase();
  const q = await db
    .from("quizzes")
    .select("id,questions,mode")
    .eq("id", id)
    .eq("owner_id", ownerId)
    .maybeSingle();
  const parsed = z.array(ExamExtractedQuestion).safeParse(q.data?.questions);
  return q.data?.mode === "extracted" && parsed.success
    ? { ownerId, db, questions: parsed.data }
    : null;
}
function failure(error: unknown) {
  return NextResponse.json(
    {
      ok: false,
      error:
        error instanceof UnauthorizedError
          ? "로그인이 필요해요."
          : "기출 풀이 기록을 처리하지 못했어요. 다시 시도해주세요.",
    },
    { status: error instanceof UnauthorizedError ? 401 : 500 },
  );
}
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const loaded = await load(id);
    if (!loaded)
      return NextResponse.json({ ok: false, error: "기출문제를 찾을 수 없어요." }, { status: 404 });
    const rows = await loaded.db
      .from("quiz_attempts")
      .select("id,created_at,results")
      .eq("owner_id", loaded.ownerId)
      .eq("quiz_id", id)
      .order("created_at", { ascending: false })
      .limit(5000);
    if (rows.error) throw rows.error;
    return NextResponse.json(
      {
        ok: true,
        ...pastExamProgress(loaded.questions, rows.data),
        historyTruncated: rows.data.length === 5000,
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    if (e instanceof ProviderBillingError) {
      return NextResponse.json({ ok: false, error: e.message }, { status: 402 });
    }
    return failure(e);
  }
}
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  let refundGrading: (() => Promise<void>) | undefined;
  try {
    const { id } = await params;
    const loaded = await load(id);
    if (!loaded)
      return NextResponse.json({ ok: false, error: "기출문제를 찾을 수 없어요." }, { status: 404 });
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success)
      return NextResponse.json({ ok: false, error: "답안을 확인해주세요." }, { status: 400 });
    const body = parsed.data,
      q = loaded.questions.find((q) => q.id === body.questionId);
    if (!q)
      return NextResponse.json({ ok: false, error: "문항 번호를 확인해주세요." }, { status: 400 });
    const scope = { ownerId: loaded.ownerId, quizId: id, attemptId: body.attemptId };
    const existing = await getAttemptResults(scope);
    const previous = existing?.find((r) => r.questionId === q.id);
    if (previous?.submitted === body.response && body.selfAssessment === undefined)
      return NextResponse.json({
        ok: true,
        attemptId: body.attemptId,
        result: previous,
        reused: true,
      });
    let result: GradedResult = {
      questionId: q.id,
      kind: q.kind,
      correct: false,
      answer: q.answer ?? "",
      submitted: body.response,
      explanation: q.explanation ?? "",
      evidence: q.sourceQuote,
      evidencePage: q.sourcePageNum,
    };
    if (
      body.selfAssessment !== undefined &&
      (q.kind !== "multiple-choice" || !q.answer || q.needsManualCheck || q.answerSource === "ai")
    )
      result = {
        ...result,
        correct: body.selfAssessment,
        gradingNote: "본인이 원문과 대조해 표시한 연습 판정이에요.",
        selfAssessment: { accepted: body.selfAssessment, originalCorrect: false },
      };
    else if (!q.answer || q.needsManualCheck || q.answerSource === "ai")
      return NextResponse.json({
        ok: true,
        pending: true,
        result,
        reason: "원문에 정답이 없어 자동 판정을 보류했어요. 자료와 대조한 뒤 직접 표시해주세요.",
      });
    else if (q.kind === "multiple-choice") {
      const keys = pastExamAnswerKeys(body.response);
      if (!keys.length || keys.some((k) => !q.choices?.some((c) => c.key === k)))
        return NextResponse.json(
          { ok: false, error: "원문에 있는 보기를 선택해주세요." },
          { status: 400 },
        );
      result.correct = pastExamCorrect(body.response, q.answer);
    } else {
      const reference: QuizQuestionT = {
        id: q.id,
        kind: q.kind,
        difficulty: "보통",
        topic: "기출 원문",
        stem: q.stem,
        choices: null,
        answer: pastWrittenReference(q),
        explanation: q.explanation ?? "",
        evidence: q.sourceQuote,
        evidencePage: q.sourcePageNum,
      };
      const graded = gradeQuiz([reference], [{ questionId: q.id, response: body.response }]);
      if (
        body.response.normalize("NFKC").replace(/\s/g, "") ===
        reference.answer.normalize("NFKC").replace(/\s/g, "")
      )
        result = { ...graded.results[0], correct: true };
      else if (
        q.kind === "essay" &&
        pastWrittenReference(q) !== q.answer &&
        isBarePastOx(body.response)
      ) {
        result = {
          ...graded.results[0],
          correct: false,
          gradingNote:
            "O/X 판정뿐 아니라 논리적 근거 설명도 필요한 문항이에요. 근거를 함께 적어주세요.",
        };
      } else {
        const blocked = await guardRateLimit("ai", loaded.ownerId, {
          aiReserveUsd: AI_RESERVE_USD.grade,
        });
        if (blocked) return blocked;
        const assisted = await gradeWithLlmAssist(graded, [reference], {
          ownerId: loaded.ownerId,
          quizId: id,
        });
        refundGrading = assisted.refund;
        result = assisted.results[0];
        if (!result.llmGraded && !result.llmPromoted)
          return NextResponse.json({
            ok: true,
            pending: true,
            result,
            reason:
              "의미 채점을 완료하지 못해 판정을 보류했어요. 원문 답안과 비교하고 직접 표시할 수 있어요.",
          });
      }
    }
    result = await savePastAttempt({ ...scope, result });
    refundGrading = undefined;
    await ensureReviewCards({ ownerId: loaded.ownerId, quizId: id, questionIds: [q.id] });
    return NextResponse.json({ ok: true, attemptId: body.attemptId, result });
  } catch (e) {
    // The graded answer was not saved, so the student has nothing for the allowance.
    await refundGrading?.();
    if (e instanceof ProviderBillingError) {
      return NextResponse.json({ ok: false, error: e.message }, { status: 402 });
    }
    return failure(e);
  }
}
