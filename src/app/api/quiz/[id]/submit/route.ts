import { NextResponse } from "next/server";
import { ZodError, z } from "zod";
import { AI_RESERVE_USD } from "@/lib/ai-budget";
import { getOwnerId, UnauthorizedError } from "@/lib/auth";
import { getAttemptResults, upsertAttemptResults } from "@/lib/data/attempts";
import { ensureReviewCards, rateUnratedDueCards } from "@/lib/data/reviews";
import { applyWrongLoop } from "@/lib/data/wrong-loop";
import { ProviderBillingError } from "@/lib/llm-efficiency";
import { guardRateLimit } from "@/lib/ratelimit";
import { QuizQuestion } from "@/lib/schemas";
import { logServerError } from "@/lib/server-log";
import { gradeQuiz, type SubmittedAnswer } from "@/lib/services/grade-quiz";
import { gradeWithLlmAssist, needsLlmGrading } from "@/lib/services/grade-quiz-llm";
import { studentMessage } from "@/lib/student-error";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const SubmitBody = z
  .object({
    answers: z
      .array(
        z.union([
          z.object({
            questionId: z.number().int(),
            choice: z.enum(["A", "B", "C", "D"]),
          }),
          z.object({
            questionId: z.number().int(),
            response: z.string().max(4000),
          }),
        ]),
      )
      // 부분 제출 허용 — 답한 문제만 옴(안 푼 문제 빈 답 강제 X). grade-one이 이미 누적
      // 저장했으니 0개여도 마감만 하면 됨.
      .max(50)
      .superRefine((answers, ctx) => {
        const seen = new Set<number>();
        for (const answer of answers) {
          if (seen.has(answer.questionId)) {
            ctx.addIssue({
              code: "custom",
              message: `같은 문제(${answer.questionId})의 답이 두 번 들어왔어요.`,
            });
          }
          seen.add(answer.questionId);
        }
      }),
    /** grade-one이 만든 진행 attempt — 같은 attempt를 마감해 중복 INSERT 방지. */
    attemptId: z.string().uuid().optional(),
    /** 풀면서 "헷갈리면 표시"를 누른 문제. */
    unsureIds: z.array(z.number().int()).max(50).optional(),
    durationMs: z.number().int().nonnegative().optional(),
    mode: z.literal("exam").optional(),
    submissionId: z.string().uuid().optional(),
    /** "review"/"loop": answered in 오늘 복습, so due cards left unrated move on by result. */
    scope: z.enum(["quiz", "wrong", "review", "loop"]).optional(),
  })
  .refine(
    (body) => (body.mode === "exam" ? !!body.submissionId && !body.attemptId : !body.submissionId),
    {
      message: "시험처럼 풀기는 새 풀이로 제출해 주세요.",
    },
  );

interface SubmitOk {
  ok: true;
  attemptId: string;
  score: number;
  total: number;
  results: Array<{
    questionId: number;
    kind: "multiple-choice" | "short-answer" | "essay";
    correct: boolean;
    answer: string;
    submitted: string | null;
    explanation: string;
    evidence?: string;
    evidencePage?: number | null;
    gradingNote?: string;
    llmPromoted?: boolean;
    llmGraded?: boolean;
  }>;
  watermark: string;
}

/**
 * Quiz 제출 — 라우트는 인증 + 입력검증 + DB만 책임.
 * 채점 로직은 lib/services/grade-quiz.ts (순수 함수, 단위 테스트 가능).
 *
 * 0009 마이그레이션부터 results 컬럼에도 채점 결과를 영구 보관 →
 * Today·복습 큐·다시보기 페이지가 attempt 단건 select 한 번으로 결과를 복원.
 */
export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse<SubmitOk | { ok: false; error: string }>> {
  let ownerId: string;
  try {
    ownerId = await getOwnerId();
  } catch (e) {
    if (e instanceof UnauthorizedError) {
      return NextResponse.json({ ok: false, error: e.message }, { status: 401 });
    }
    throw e;
  }

  const { id: quizId } = await context.params;

  let body: z.infer<typeof SubmitBody>;
  try {
    const json = await req.json();
    body = SubmitBody.parse(json);
  } catch (e) {
    return NextResponse.json(
      {
        ok: false,
        error: studentMessage(
          e instanceof ZodError ? e.issues[0]?.message : e,
          "입력한 내용을 다시 확인해 주세요.",
        ),
      },
      { status: 400 },
    );
  }

  const admin = getAdminSupabase();
  // owner 가드를 쿼리 단계에 — 다른 사용자 quiz 존재 정보 누출 방지.
  const { data: quiz, error: quizErr } = await admin
    .from("quizzes")
    .select("id, owner_id, questions, watermark, mode")
    .eq("id", quizId)
    .eq("owner_id", ownerId)
    .maybeSingle();

  if (quizErr || !quiz) {
    return NextResponse.json({ ok: false, error: "문제를 찾을 수 없어요" }, { status: 404 });
  }

  let questions: z.infer<typeof QuizQuestion>[];
  try {
    questions = z.array(QuizQuestion).parse(quiz.questions);
  } catch (e) {
    // 0009 이전 또는 손상된 스키마의 quiz.questions가 통과되면 500 throw → 사용자 풀이 결과 날아감.
    logServerError("[quiz.submit] stored questions are invalid", e);
    return NextResponse.json(
      {
        ok: false,
        error: "문제 데이터가 손상됐어요. 문제를 새로 만들어 주세요.",
      },
      { status: 500 },
    );
  }

  const questionIds = new Set(questions.map((question) => question.id));
  const unknownId = body.answers.find((answer) => !questionIds.has(answer.questionId));
  if (unknownId) {
    return NextResponse.json(
      { ok: false, error: "이 퀴즈에 없는 문제 번호예요." },
      { status: 400 },
    );
  }

  const existing = body.attemptId
    ? await getAttemptResults({ ownerId, quizId, attemptId: body.attemptId })
    : [];
  if (body.attemptId && existing === null) {
    return NextResponse.json(
      { ok: false, error: "이 풀이 기록을 이어갈 수 없어요. 페이지를 새로고침해 주세요." },
      { status: 409 },
    );
  }
  if (body.answers.length === 0 && !body.attemptId) {
    return NextResponse.json(
      { ok: false, error: "먼저 한 문제 이상 풀어주세요." },
      { status: 400 },
    );
  }

  const previouslySubmitted = body.submissionId
    ? await getAttemptResults({ ownerId, quizId, attemptId: body.submissionId })
    : null;
  if (previouslySubmitted && body.submissionId) {
    if (quiz.mode !== "twin")
      await ensureReviewCards({
        ownerId,
        quizId,
        results: previouslySubmitted,
      });
    return submitResponse(
      {
        attemptId: body.submissionId,
        score: previouslySubmitted.filter((result) => result.correct).length,
        total: previouslySubmitted.length,
        results: previouslySubmitted,
      },
      quiz.watermark,
      questions,
    );
  }

  // grade-one에서 이미 판정한 똑같은 답은 그대로 재사용한다. 마지막 제출 때 AI를 다시
  // 호출해 같은 답의 정오가 뒤바뀌는 일을 막고, 아직 판정하지 못한 답만 새로 채점한다.
  const existingById = new Map((existing ?? []).map((result) => [result.questionId, result]));
  const answerById = new Map(body.answers.map((answer) => [answer.questionId, answer]));
  const questionsToGrade = questions.filter((question) => {
    const answer = answerById.get(question.id);
    if (!answer) return body.mode === "exam";
    const judged = existingById.get(question.id);
    // The first judged answer counts, so a later one is not graded again.
    if (judged && !judged.gradingSkipped) return false;
    return judged?.submitted !== submittedValue(answer);
  });
  const answersToGrade = questionsToGrade
    .map((question) => answerById.get(question.id))
    .filter((answer): answer is SubmittedAnswer => Boolean(answer));

  const baseGraded = gradeQuiz(questionsToGrade, answersToGrade);
  if (needsLlmGrading(baseGraded, questionsToGrade)) {
    const blocked = await guardRateLimit("ai", ownerId, { aiReserveUsd: AI_RESERVE_USD.grade });
    if (blocked) return blocked;
  }
  const graded = await gradeWithLlmAssist(baseGraded, questionsToGrade, { ownerId, quizId }).catch(
    (error: unknown) => {
      if (error instanceof ProviderBillingError) return error;
      throw error;
    },
  );
  if (graded instanceof ProviderBillingError) {
    return NextResponse.json({ ok: false, error: graded.message }, { status: 402 });
  }

  // grade-one이 만든 attempt를 마감(UPSERT) — 새 INSERT 안 함(중복 attempt 방지).
  // 이번 제출분을 기존 누적 results에 병합하고, 마감된 전체 results를 받아 결과 화면에 쓴다.
  const unsureIds = new Set(body.unsureIds);
  const saved = await upsertAttemptResults({
    ownerId,
    quizId,
    newResults: graded.results.map((result) => ({
      ...result,
      unsure: unsureIds.has(result.questionId) || undefined,
    })),
    attemptId: body.attemptId ?? null,
    submissionId: body.submissionId,
    durationMs: body.durationMs ?? null,
  });
  if (saved) {
    if (quiz.mode !== "twin")
      await ensureReviewCards({
        ownerId,
        quizId,
        results: saved.results,
      });
    // Only answers graded now: the ones reused from grade-one already moved the loop.
    const topicById = new Map(questions.map((question) => [question.id, question.topic]));
    await applyWrongLoop({
      ownerId,
      quizId,
      // An answer no one judged says nothing about what the student knows.
      grades: graded.results
        .filter((result) => !result.gradingSkipped)
        .map((result) => ({
          questionId: result.questionId,
          correct: result.correct,
          topic: topicById.get(result.questionId),
        })),
    });
  }

  if (!saved) {
    await graded.refund?.();
    return NextResponse.json(
      { ok: false, error: "시도 기록 실패 — 잠시 후 다시 시도해주세요." },
      { status: 500 },
    );
  }

  // Only cards that already exist move: a twin seeds none, but one rated by hand has one.
  if (body.scope === "review" || body.scope === "loop") {
    await rateUnratedDueCards({
      ownerId,
      quizId,
      results: saved.results
        .filter((result) => !result.gradingSkipped || result.selfAssessment)
        .map((result) => ({
          questionId: result.questionId,
          correct: result.correct || result.selfAssessment?.accepted === true,
          unsure: result.unsure,
        })),
      since: new Date(Date.now() - (body.durationMs ?? 0) - 60_000),
    }).catch(() => console.error("[submit] review auto-rate failed"));
  }

  return submitResponse(saved, quiz.watermark, questions);
}

function submitResponse(
  saved: NonNullable<Awaited<ReturnType<typeof upsertAttemptResults>>>,
  watermark: string,
  questions: z.infer<typeof QuizQuestion>[],
) {
  // Exam-paper solutions come from the quiz, so attempts never store them twice.
  const byId = new Map(questions.map((q) => [q.id, q]));
  return NextResponse.json({
    ok: true as const,
    attemptId: saved.attemptId,
    score: saved.score,
    total: saved.total,
    results: saved.results.map((r) => ({
      questionId: r.questionId,
      examPoints: r.examPoints,
      rubricFeedback: r.rubricFeedback,
      kind: r.kind,
      correct: r.correct,
      answer: r.answer,
      submitted: r.submitted,
      explanation: r.explanation,
      evidence: r.evidence,
      evidencePage: r.evidencePage,
      gradingNote: r.gradingNote,
      llmPromoted: r.llmPromoted,
      llmGraded: r.llmGraded,
      partial: r.partial,
      whyWrong: r.whyWrong,
      unsure: r.unsure,
      selfAssessment: r.selfAssessment,
      ...solutionExtras(byId.get(r.questionId)),
    })),
    watermark,
  });
}

function submittedValue(answer: SubmittedAnswer): string {
  return typeof answer.choice === "string" ? answer.choice : answer.response.trim();
}

function solutionExtras(question: z.infer<typeof QuizQuestion> | undefined) {
  return { steps: question?.paper?.steps, trap: question?.trapAnalysis ?? undefined };
}
