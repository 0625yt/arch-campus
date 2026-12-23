"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type Dispatch,
  type MutableRefObject,
  type ReactNode,
  type SetStateAction,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import {
  PaperAnswerInput,
  PaperQuestionHead,
  PaperSolution,
} from "@/components/exam-paper-question";
import { ExamRubricFeedback } from "@/components/exam-rubric-feedback";
import { FeedbackTriggerButton } from "@/components/feedback-trigger-button";
import { BackLink } from "@/components/page-header";
import { QuizQuestionPrompt } from "@/components/quiz-passage";
import { RichText } from "@/components/rich-text";
import { SelfAssessmentControl } from "@/components/self-assessment-control";
import { clientErrorMessage } from "@/lib/client-error";
import type { QuizSolveView } from "@/lib/data/quizzes";
import { itemFigure } from "@/lib/exam-paper/schema";
import { isImeComposing } from "@/lib/ime";
import { choiceLabel, QuizResultView, type ResultQuestion } from "./quiz-result-view";

type SolveMode = "practice" | "exam";

type Choice = "A" | "B" | "C" | "D";

interface PartialGrade {
  matchedParts: string[];
  missingParts: string[];
  requiredCount: number;
}

interface SubmitResult {
  /** Exam-paper worked solution and the usual mistake. */
  steps?: string[];
  trap?: string;
  questionId: number;
  kind: "multiple-choice" | "short-answer" | "essay";
  correct: boolean;
  answer: string;
  submitted: string | null;
  explanation: string;
  evidence?: string;
  evidencePage?: number | null;
  gradingNote?: string;
  examPoints?: number;
  rubricFeedback?: import("@/lib/exam-feedback").RubricFeedbackT;
  /** true면 정확 매칭 실패였는데 LLM이 의미 등가로 판단해 정답 promote (단답형만). */
  llmPromoted?: boolean;
  /** 서술형을 모범답안 기준으로 의미 채점한 경우. */
  llmGraded?: boolean;
  selfAssessment?: import("@/lib/services/grade-quiz").GradedResult["selfAssessment"];
  /** 복수 필수답 부분 채점 (예: "둘 다 쓰세요"). */
  partial?: PartialGrade;
  /** 단답형 오답일 때 내 답이 왜 틀렸는지. */
  whyWrong?: string;
}

/**
 * /api/quiz/[id]/grade-one 응답 — 첫 채점에서 attemptId를 받고 이후 같은 시도에 누적.
 */
interface StepGradeResult {
  questionId: number;
  kind: "multiple-choice" | "short-answer" | "essay";
  correct: boolean;
  answer: string;
  submitted: string | null;
  explanation: string;
  evidence: string;
  evidencePage: number | null;
  gradingNote?: string;
  examPoints?: number;
  rubricFeedback?: import("@/lib/exam-feedback").RubricFeedbackT;
  llmPromoted?: boolean;
  llmGraded?: boolean;
  selfAssessment?: import("@/lib/services/grade-quiz").GradedResult["selfAssessment"];
  partial?: PartialGrade;
  whyWrong?: string;
  steps?: string[];
  trap?: string;
}

interface SubmitOk {
  ok: true;
  attemptId: string;
  score: number;
  total: number;
  results: SubmitResult[];
  watermark: string;
}

type ApiErr = { ok: false; error: string };

type SolverProps = {
  quiz: QuizSolveView;
  scope?: "quiz" | "wrong" | "review" | "loop";
  practiceNotes?: ReactNode;
  /** Shown first on the result screen, e.g. back to the rest of today's questions. */
  continueHref?: string;
};

const subscribeToHydration = () => () => {};
const clientIsReady = () => true;
const serverIsReady = () => false;

export function QuizSolver({ quiz, scope = "quiz", practiceNotes, continueHref }: SolverProps) {
  const ready = useSyncExternalStore(subscribeToHydration, clientIsReady, serverIsReady);
  if (!ready) return <Header quiz={quiz} answeredCount={0} flaggedCount={0} elapsedLabel="0분" />;

  const draftKey = `arch-quiz-draft:${quiz.id}${scope === "quiz" ? "" : `:${scope}`}`;
  const scopeKey =
    scope === "quiz" ? draftKey : `${draftKey}:${quiz.questions.map((q) => q.id).join(",")}`;
  return (
    <QuizSession
      key={scopeKey}
      quiz={quiz}
      scope={scope}
      practiceNotes={practiceNotes}
      draftKey={scopeKey}
      continueHref={continueHref}
    />
  );
}

function QuizSession({
  quiz,
  scope,
  practiceNotes,
  draftKey,
  continueHref,
}: SolverProps & { draftKey: string }) {
  const router = useRouter();
  const [draft] = useState(() => readDraft(draftKey));
  const [mode, setMode] = useState<SolveMode>(
    scope === "quiz" && draft?.mode === "exam" ? "exam" : "practice",
  );

  const [phase, setPhase] = useState<"solve" | "result">("solve");
  // 풀던 중 자료를 보러 나갔다 와도 답·진행이 유지되게 sessionStorage 초안에서 복원.
  const [answers, setAnswers] = useState<Record<number, string>>(() => draft?.answers ?? {});
  const [shownHints, setShownHints] = useState<Record<number, boolean>>(
    () => draft?.shownHints ?? {},
  );
  const [flagged, setFlagged] = useState<Record<number, boolean>>(() => draft?.flagged ?? {});
  const [result, setResult] = useState<SubmitOk | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [startedAt] = useState<number>(() => draft?.startedAt ?? Date.now());
  const [elapsedLabel, setElapsedLabel] = useState("0분");
  // step-by-step에서 한 문제씩 즉시 채점한 결과를 모아둠. 서버의 같은 attempt에도
  // 동시에 누적돼 중간에 나가더라도 푼 문제의 결과가 사라지지 않는다.
  const [stepResults, setStepResults] = useState<Record<number, StepGradeResult>>(
    () => draft?.stepResults ?? {},
  );
  // 현재 보고 있는 문제 index (0 ~ quiz.total-1). step-by-step의 핵심 state.
  const [stepIndex, setStepIndex] = useState(() => draft?.stepIndex ?? 0);
  // 이 풀이 세션의 attempt id — grade-one이 처음 채점할 때 서버가 만들어 돌려줌.
  // 이후 채점·제출이 같은 attempt에 누적되도록 들고 다닌다(중복 attempt 방지).
  const [attemptId, setAttemptId] = useState<string | null>(() => draft?.attemptId ?? null);
  const submitInFlight = useRef(false);
  const resultRef = useRef<HTMLDivElement>(null);
  const [submissionId, setSubmissionId] = useState(draft?.submissionId);
  const [submitDialogOpen, setSubmitDialogOpen] = useState(false);
  const questionRefs = useRef<Record<number, HTMLElement | null>>({});

  // 진행상황을 sessionStorage에 자동 저장 — 페이지를 떠났다 와도 복원.
  // 채점이 끝나 result phase로 가면 초안을 지운다(같은 퀴즈 재시작 시 깨끗하게).
  useEffect(() => {
    if (phase === "result") {
      clearDraft(draftKey);
      return;
    }
    writeDraft(draftKey, {
      mode,
      submissionId,
      answers,
      flagged,
      shownHints,
      stepResults,
      stepIndex,
      startedAt,
      attemptId,
    });
  }, [
    phase,
    draftKey,
    mode,
    submissionId,
    answers,
    flagged,
    shownHints,
    stepResults,
    stepIndex,
    startedAt,
    attemptId,
  ]);

  useEffect(() => {
    if (phase === "result") resultRef.current?.focus();
  }, [phase]);

  useEffect(() => {
    if (phase !== "solve") return;
    const updateElapsed = () => setElapsedLabel(formatDuration(Date.now() - startedAt));
    updateElapsed();
    const timer = window.setInterval(updateElapsed, 1000);
    return () => window.clearInterval(timer);
  }, [phase, startedAt]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape" || submitDialogOpen || !quiz.materialId) return;
      // Escape belongs to the IME, the text field or the open dialog, not to page navigation.
      if (e.isComposing || document.querySelector('[aria-modal="true"]')) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      router.push(getMaterialPath(quiz));
    }
    // Capture phase: runs before a dialog's own Escape handler removes it from the DOM.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [quiz, router, submitDialogOpen]);

  // step-by-step에서 헤더가 보여줄 카운트 — 채점 완료 문제 수가 정신 모델.
  // answers·flagged는 자식이 직접 다루고, 헤더는 보고용으로만 본다.
  const answered = quiz.questions.filter((question) => isAnswered(question, answers[question.id]));
  const completedCount = mode === "exam" ? answered.length : Object.keys(stepResults).length;
  const canChooseMode =
    scope === "quiz" &&
    !attemptId &&
    !submissionId &&
    answered.length === 0 &&
    Object.keys(shownHints).length === 0;
  // Once the student moves past the first question (or comes back to a saved attempt) the title
  // block has done its job: fold it to one line so the question starts at the top.
  const [started, setStarted] = useState(
    () => Object.keys(draft?.answers ?? {}).length > 0 || (draft?.stepIndex ?? 0) > 0,
  );
  if (stepIndex > 0 && !started) setStarted(true);
  const folded = started && phase === "solve";
  const flaggedCount = useMemo(() => Object.values(flagged).filter(Boolean).length, [flagged]);

  async function onSubmit() {
    if (submitInFlight.current) return;
    submitInFlight.current = true;
    setSubmitDialogOpen(false);
    setLoading(true);
    setError(null);
    try {
      const examSubmissionId = mode === "exam" ? (submissionId ?? crypto.randomUUID()) : undefined;
      if (examSubmissionId !== submissionId) setSubmissionId(examSubmissionId);
      const body = {
        answers: answered.map((question) =>
          question.kind === "multiple-choice"
            ? {
                questionId: question.id,
                choice: answers[question.id] as Choice,
              }
            : {
                questionId: question.id,
                response: answers[question.id]?.trim() ?? "",
              },
        ),
        attemptId: attemptId ?? undefined,
        mode: mode === "exam" ? mode : undefined,
        submissionId: examSubmissionId,
        durationMs: Date.now() - startedAt,
        scope,
      };

      const res = await fetch(`/api/quiz/${quiz.id}/submit`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as SubmitOk | ApiErr;
      if (!json.ok) {
        setError(json.error);
        return;
      }
      setElapsedLabel(formatDuration(body.durationMs));
      setResult(json);
      setPhase("result");
    } catch (e) {
      setError(
        clientErrorMessage(
          e,
          "제출하지 못했어요. 푼 답은 그대로 있으니 연결을 확인하고 다시 제출해 주세요.",
        ),
      );
    } finally {
      submitInFlight.current = false;
      setLoading(false);
    }
  }

  return (
    <>
      <Header
        quiz={quiz}
        answeredCount={completedCount}
        flaggedCount={flaggedCount}
        elapsedLabel={elapsedLabel}
        folded={folded}
        modeLabel={
          scope !== "quiz" ? undefined : mode === "exam" ? "시험처럼 풀기" : "한 문제씩 확인"
        }
      />

      {!folded && quiz.generationQuality && quiz.generationQuality.reason !== "complete" && (
        <GenerationQualityNotice quality={quiz.generationQuality} />
      )}

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-[16px] border border-[color:rgba(255,59,48,0.14)] bg-[var(--color-urgent-soft)] px-4 py-3 text-[13px] wght-560 text-[var(--color-urgent-strong)]"
        >
          {error}
        </div>
      )}

      {phase === "solve" && scope === "quiz" && (canChooseMode || !folded) && (
        <div className="mb-5 flex flex-col gap-2 print:hidden">
          {canChooseMode ? (
            <fieldset className="flex flex-wrap gap-2">
              <legend className="sr-only">풀이 방식</legend>
              {(
                [
                  ["practice", "한 문제씩 확인"],
                  ["exam", "시험처럼 풀기"],
                ] as const
              ).map(([option, label]) => (
                <label
                  key={option}
                  className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-[var(--color-apple-hairline)] bg-white px-4 text-[13px] wght-560 has-[:checked]:border-[var(--color-apple-action)] has-[:checked]:text-[var(--color-apple-action)]"
                >
                  <input
                    type="radio"
                    name="quiz-mode"
                    checked={mode === option}
                    onChange={() => setMode(option)}
                  />
                  {label}
                </label>
              ))}
            </fieldset>
          ) : (
            <p className="text-[13px] wght-620 text-[var(--color-apple-ink)]">
              {mode === "exam" ? "시험처럼 풀기" : "한 문제씩 확인"}
            </p>
          )}
          <p className="text-[13px] text-[var(--color-apple-muted)]">
            {mode === "exam"
              ? "문제 순서는 자유예요. 정답과 해설은 제출 후에 공개돼요."
              : "답을 확인할 때마다 정답과 해설이 나와요."}
          </p>
        </div>
      )}

      {(mode === "practice" || phase === "result") && practiceNotes}

      {phase === "solve" && (
        <SolveSection
          quiz={quiz}
          mode={mode}
          completedCount={completedCount}
          answers={answers}
          setAnswers={setAnswers}
          shownHints={shownHints}
          setShownHints={setShownHints}
          flagged={flagged}
          setFlagged={setFlagged}
          stepIndex={stepIndex}
          setStepIndex={setStepIndex}
          stepResults={stepResults}
          setStepResults={setStepResults}
          attemptId={attemptId}
          setAttemptId={setAttemptId}
          loading={loading}
          onSubmit={onSubmit}
          onRequestExamSubmit={() => setSubmitDialogOpen(true)}
          questionRefs={questionRefs}
          // Inside 오늘 복습 (continueHref) a refresh would rebuild the queue mid-block.
          refreshOnSelfAssess={scope !== "loop" && !continueHref}
        />
      )}

      {phase === "result" && result && (
        <div ref={resultRef} tabIndex={-1} className="scroll-mt-6 outline-none">
          <ResultSection
            quiz={quiz}
            result={result}
            durationLabel={elapsedLabel}
            continueHref={continueHref}
          />
        </div>
      )}
      <ConfirmDialog
        open={submitDialogOpen}
        title="답안을 제출할까요?"
        description={
          answered.length === quiz.total
            ? "제출하면 정답과 해설을 확인할 수 있어요."
            : `미응답 ${quiz.total - answered.length}문제는 0점으로 채점돼요.`
        }
        focusCancel
        cancelLabel="계속 풀기"
        confirmLabel="답안 제출"
        onConfirm={onSubmit}
        onClose={() => setSubmitDialogOpen(false)}
      />
    </>
  );
}

function GenerationQualityNotice({
  quality,
}: {
  quality: NonNullable<QuizSolveView["generationQuality"]>;
}) {
  const sourceLimited = quality.reason === "source-limited";
  return (
    <div
      role={sourceLimited ? "status" : "alert"}
      className="mb-5 border-y border-[var(--color-apple-hairline)] py-3 text-[13px] leading-relaxed text-[var(--color-apple-muted)]"
    >
      <span className="wght-620 text-[var(--color-apple-ink)]">
        {quality.requested}개 중 {quality.generated}개를 준비했어요.
      </span>{" "}
      {sourceLimited
        ? "자료에서 근거가 분명한 서로 다른 문제만 남겼습니다. 개수를 맞추려고 반복하거나 지어내지 않았어요."
        : "일부 생성 단계가 완전히 끝나지 않아 준비된 문제만 남겼습니다. 필요한 경우 다시 만들기를 권장해요."}
    </div>
  );
}

function Header({
  quiz,
  answeredCount,
  flaggedCount,
  elapsedLabel,
  folded = false,
  modeLabel,
}: {
  quiz: QuizSolveView;
  answeredCount: number;
  flaggedCount: number;
  elapsedLabel: string;
  /** One line (way back, title, time) while solving; the counts are in the progress card. */
  folded?: boolean;
  modeLabel?: string;
}) {
  if (folded)
    return (
      <header className="mb-3 flex min-h-11 items-center gap-3">
        {quiz.materialId && (
          <BackLink href={getMaterialPath(quiz)} label="자료" className="shrink-0" />
        )}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[15px] leading-snug wght-600 text-fg">{quiz.title}</h1>
          <p className="truncate text-[13px] text-fg-muted">
            {modeLabel ? `${modeLabel}, ` : ""}
            <span className="tabular-nums">{elapsedLabel}</span>
          </p>
        </div>
      </header>
    );
  return (
    <header className="mb-4 fade-up sm:mb-6">
      {quiz.materialId && <BackLink href={getMaterialPath(quiz)} label="자료" className="mb-4" />}
      <p className="text-[13px] wght-450 text-[var(--color-apple-muted)]">
        {quiz.total}문제, {quiz.difficulty}
      </p>
      <h1
        className="mt-1 break-keep text-[24px] leading-tight wght-620 text-[var(--color-apple-ink)] sm:text-[34px]"
        style={{ letterSpacing: "-0.012em" }}
      >
        {quiz.title}
      </h1>
      {/* Phones already have these counts in the progress card right below. */}
      <dl className="mt-3 hidden flex-wrap gap-x-4 gap-y-1 sm:flex text-[13px] text-[var(--color-apple-muted)]">
        <MetaStat label="푼 문제" value={`${answeredCount}/${quiz.total}`} />
        <MetaStat label="헷갈림" value={`${flaggedCount}개`} />
        <MetaStat label="걸린 시간" value={elapsedLabel} />
      </dl>
    </header>
  );
}

/**
 * 풀이 본체 — step-by-step 패턴 (2026-05-28 재설계).
 *
 * 종전: 모든 문제 카드를 세로로 깔고 사용자가 스크롤하며 답하다 마지막에 일괄 제출.
 *       30문제일 때 화면 부담 큼·진행감 약함·정답·해설을 끝나야 봄.
 * 변경: 한 번에 한 문제만. 답 → "확인" → grade-one으로 즉시 채점 → 정답·해설 표시 →
 *       "다음 문제" / "결과 보기" 액션.
 *
 * attempt는 단건 채점(grade-one) 시점부터 점진적으로 누적된다 — 한 문제 풀 때마다
 * 서버가 attempt에 그 결과를 병합한다. 그래서 도중에 나가도 푼 만큼 오답 큐에 반영된다.
 * 마지막 onSubmit은 그 attempt를 마감(전체 정리)하는 역할.
 */
function SolveSection({
  quiz,
  mode,
  completedCount,
  answers,
  setAnswers,
  shownHints,
  setShownHints,
  flagged,
  setFlagged,
  stepIndex,
  setStepIndex,
  stepResults,
  setStepResults,
  attemptId,
  setAttemptId,
  loading,
  onSubmit,
  onRequestExamSubmit,
  questionRefs,
  refreshOnSelfAssess = true,
}: {
  refreshOnSelfAssess?: boolean;
  quiz: QuizSolveView;
  mode: SolveMode;
  completedCount: number;
  answers: Record<number, string>;
  setAnswers: Dispatch<SetStateAction<Record<number, string>>>;
  shownHints: Record<number, boolean>;
  setShownHints: Dispatch<SetStateAction<Record<number, boolean>>>;
  flagged: Record<number, boolean>;
  setFlagged: Dispatch<SetStateAction<Record<number, boolean>>>;
  stepIndex: number;
  setStepIndex: Dispatch<SetStateAction<number>>;
  stepResults: Record<number, StepGradeResult>;
  setStepResults: Dispatch<SetStateAction<Record<number, StepGradeResult>>>;
  attemptId: string | null;
  setAttemptId: Dispatch<SetStateAction<string | null>>;
  loading: boolean;
  onSubmit: () => void;
  onRequestExamSubmit: () => void;
  questionRefs: MutableRefObject<Record<number, HTMLElement | null>>;
}) {
  const examMode = mode === "exam";
  const progress = quiz.total > 0 ? Math.round((completedCount / quiz.total) * 100) : 0;
  const remaining = quiz.total - completedCount;
  const currentQuestion = quiz.questions[stepIndex];
  const currentGraded = currentQuestion ? stepResults[currentQuestion.id] : undefined;
  const isReviewing = Boolean(currentGraded);
  const isLastStep = stepIndex === quiz.total - 1;
  const [stepError, setStepError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const hasRenderedStep = useRef(false);

  // 현재 step이 바뀌면 오류를 지우고 새 문제의 시작점으로 이동한다.
  // 정답 근거를 읽고 아래쪽에서 "다음"을 누른 뒤 같은 스크롤 위치에 남는 문제를 막는다.
  useEffect(() => {
    setStepError(null);
    if (!hasRenderedStep.current) {
      hasRenderedStep.current = true;
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      const target = currentQuestion ? questionRefs.current[currentQuestion.id] : null;
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      target?.scrollIntoView({ block: "start", behavior: reducedMotion ? "auto" : "smooth" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [currentQuestion, questionRefs]);

  async function onConfirm() {
    if (!currentQuestion || examMode || confirming) return;
    const value = answers[currentQuestion.id];
    if (!isAnswered(currentQuestion, value)) return;
    setConfirming(true);
    setStepError(null);
    try {
      const answer =
        currentQuestion.kind === "multiple-choice"
          ? { questionId: currentQuestion.id, choice: value as Choice }
          : { questionId: currentQuestion.id, response: value?.trim() ?? "" };
      // attemptId를 함께 보내 푼 즉시 같은 attempt에 누적 저장(도중 이탈해도 반영).
      const body = { answer, attemptId: attemptId ?? undefined };
      const res = await fetch(`/api/quiz/${quiz.id}/grade-one`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as
        | { ok: true; result: StepGradeResult; attemptId: string }
        | { ok: false; error: string };
      if (!json.ok) {
        setStepError(json.error);
        return;
      }
      // 첫 채점이면 서버가 만든 attemptId를 기억 — 이후 채점·제출이 같은 attempt에 누적.
      if (json.attemptId) setAttemptId(json.attemptId);
      setStepResults((prev) => ({ ...prev, [currentQuestion.id]: json.result }));
      // Bring the verdict up next to the fixed action bar so it is read without hunting for it.
      window.requestAnimationFrame(() => {
        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        document
          .getElementById(`grade-feedback-${currentQuestion.id}`)
          ?.scrollIntoView({ block: "nearest", behavior: reducedMotion ? "auto" : "smooth" });
      });
    } catch (e) {
      setStepError(
        clientErrorMessage(e, "채점하지 못했어요. 연결을 확인하고 다시 확인을 눌러 주세요."),
      );
    } finally {
      setConfirming(false);
    }
  }

  function onNext() {
    if (isLastStep) {
      const firstUnfinished = quiz.questions.findIndex((question) => !stepResults[question.id]);
      if (firstUnfinished >= 0) {
        setStepIndex(firstUnfinished);
        return;
      }
      onSubmit();
      return;
    }
    setStepIndex((i) => Math.min(i + 1, quiz.total - 1));
  }

  function onJump(targetIndex: number) {
    if (!loading && !confirming) setStepIndex(Math.min(Math.max(targetIndex, 0), quiz.total - 1));
  }

  // 채점 결과를 지워 이 문제를 다시 풀게 한다. 답이 틀린 것 같을 때 처음부터
  // 다시 시작하지 않고 그 문제만 재시도. 최종 점수는 마지막 채점 기준.
  function onRetry() {
    if (!currentQuestion) return;
    setStepResults((prev) => {
      const next = { ...prev };
      delete next[currentQuestion.id];
      return next;
    });
    setStepError(null);
  }

  if (!currentQuestion) {
    return (
      <section className="rounded-[16px] border border-[var(--color-apple-hairline)] bg-white p-6 text-[14px] text-[var(--color-apple-muted)]">
        문제를 불러올 수 없어요.
      </section>
    );
  }

  const value = answers[currentQuestion.id];
  const canConfirm = isAnswered(currentQuestion, value) && !isReviewing && !confirming;

  return (
    <section className="grid grid-cols-1 gap-5 md:grid-cols-[190px_minmax(0,1fr)] md:gap-5 xl:grid-cols-[240px_minmax(0,1fr)] xl:gap-8">
      {/* 좌측 미니맵 — step-by-step에 맞춰 "현재/완료/미완료" 3색 + 현재 step highlight */}
      <aside className="fade-up sticky top-2 z-20 md:relative md:top-6 md:z-auto md:self-start">
        <StepMinimapMobile
          quiz={quiz}
          stepIndex={stepIndex}
          stepResults={stepResults}
          examAnswers={examMode ? answers : undefined}
          flagged={flagged}
          onJump={onJump}
          progress={progress}
          remaining={remaining}
        />

        <div className="hidden rounded-[18px] border border-[var(--color-apple-hairline)] bg-white/92 p-4 shadow-[0_20px_60px_rgba(15,23,42,0.06)] backdrop-blur-xl md:block xl:rounded-[24px] xl:p-5">
          <p className="text-[12px] wght-560 text-[var(--color-apple-muted)]">점검 현황</p>
          <p
            className="mt-3 text-[30px] leading-none wght-620 text-[var(--color-apple-ink)]"
            style={{ letterSpacing: "-0.024em" }}
          >
            {progress}%
          </p>
          <p className="mt-2 break-keep text-[13px] leading-[1.55] text-[var(--color-apple-muted)]">
            {examMode
              ? `답변 ${completedCount}문제 · 미응답 ${remaining}문제`
              : remaining === 0
                ? "모두 풀어봤어요. 결과를 보고 오답만 한 번 더 점검해요."
                : `${remaining}문제 더 풀면 결과로 넘어가요.`}
          </p>

          <div
            role="progressbar"
            aria-label="문제 풀이 진행률"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            className="mt-5 h-2 overflow-hidden rounded-full bg-[var(--color-apple-pearl)]"
          >
            <div
              className="h-full rounded-full bg-[var(--color-apple-action)] transition-[width] duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>

          {/* 6열 그리드 — 현재 step은 진한 액션색 ring, 정답은 차분한 액션 tint,
              오답은 urgent tint, 미답은 회색. 사용자가 어디까지 왔는지 한눈에. */}
          <div className="mt-6 grid grid-cols-5 gap-1.5 xl:grid-cols-6">
            {quiz.questions.map((q, index) => {
              const graded = stepResults[q.id];
              const answeredHere = examMode && isAnswered(q, answers[q.id]);
              const isCurrent = index === stepIndex;
              const isFlagged = Boolean(flagged[q.id]);
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => onJump(index)}
                  aria-label={`${index + 1}번 문제${graded ? (graded.correct ? ", 정답" : ", 오답") : answeredHere ? ", 답변 입력" : ", 미완료"}${isFlagged ? ", 헷갈림 표시" : ""}`}
                  aria-current={isCurrent ? "step" : undefined}
                  className={[
                    "inline-flex aspect-square w-full items-center justify-center rounded-[10px] border text-[12px] wght-560 tabular-nums transition-colors",
                    graded
                      ? graded.correct
                        ? "border-[color:rgba(59,130,246,0.14)] bg-[color:rgba(59,130,246,0.10)] text-[var(--color-apple-action)]"
                        : "border-[color:rgba(255,59,48,0.20)] bg-[var(--color-urgent-soft)] text-[var(--color-urgent-strong)]"
                      : answeredHere
                        ? "border-[var(--color-apple-action)]/20 bg-[var(--color-apple-action)]/10 text-[var(--color-apple-action)]"
                        : "border-[var(--color-apple-hairline)] bg-white text-[var(--color-apple-muted)] hover:border-[var(--color-apple-action)]/25 hover:text-[var(--color-apple-ink)]",
                    isCurrent ? "ring-2 ring-[var(--color-apple-action)] ring-offset-1" : "",
                    isFlagged ? "ring-2 ring-[color:rgba(255,159,10,0.20)]" : "",
                  ].join(" ")}
                >
                  {index + 1}
                </button>
              );
            })}
          </div>

          {!examMode && (
            <div className="mt-6 rounded-[18px] bg-[var(--color-apple-pearl)] p-4">
              <p className="text-[12px] wght-560 text-[var(--color-apple-ink)]">한 문제씩 점검</p>
              <ol className="mt-2 space-y-2 break-keep text-[12.5px] leading-[1.55] text-[var(--color-apple-muted)]">
                <li>1. 답 선택 후 확인</li>
                <li>2. 정답과 근거 확인</li>
                <li>3. 다음 문제로 이동</li>
              </ol>
            </div>
          )}
        </div>
      </aside>

      {/* 우측 — 현재 step 하나만 노출. ref는 부모가 기대하는 questionRefs 그대로 채워둠
          (다른 화면에서 ID로 찾을 수 있게). */}
      <div className="flex flex-col gap-5">
        <article
          ref={(node) => {
            questionRefs.current[currentQuestion.id] = node;
          }}
          className="fade-up scroll-mt-44 rounded-[20px] border border-[var(--color-apple-hairline)] bg-white/96 p-5 shadow-[0_20px_70px_rgba(15,23,42,0.05)] backdrop-blur-xl sm:rounded-[24px] sm:p-6 md:scroll-mt-28"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <p className="min-w-0 flex-1 break-keep text-[12px] wght-560 text-[var(--color-apple-muted)] wrap-anywhere">
              <span className="sr-only">
                {stepIndex + 1} / {quiz.total} ·{" "}
              </span>
              {currentQuestion.topic} · {currentQuestion.difficulty}
              {currentQuestion.exam &&
                ` · 안내문 ${currentQuestion.exam.number}번 · ${currentQuestion.exam.points}점 · ${currentQuestion.exam.answerFormat}`}
            </p>
            <button
              type="button"
              onClick={() =>
                setFlagged((prev) => ({
                  ...prev,
                  [currentQuestion.id]: !prev[currentQuestion.id],
                }))
              }
              disabled={isReviewing || loading || confirming}
              className={[
                "inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-full px-3.5 text-[12.5px] wght-560 transition-colors disabled:opacity-50",
                flagged[currentQuestion.id]
                  ? "bg-[color:rgba(255,159,10,0.14)] text-[color:rgb(180,83,9)]"
                  : "bg-[var(--color-apple-pearl)] text-[var(--color-apple-muted)] hover:text-[var(--color-apple-ink)]",
              ].join(" ")}
            >
              {flagged[currentQuestion.id] ? "헷갈림 표시됨" : "헷갈리면 표시"}
            </button>
          </div>
          {currentQuestion.paper ? (
            <PaperQuestionHead
              paper={currentQuestion.paper}
              showHeader={Boolean(currentQuestion.paper.header)}
              showGroup
            />
          ) : (
            <QuizQuestionPrompt
              stem={currentQuestion.stem}
              passage={currentQuestion.passage}
              visual={currentQuestion.visual}
              className="mt-3 text-[16px] leading-[1.6] wght-560 text-[var(--color-apple-ink)] break-keep wrap-anywhere sm:text-[17px]"
            />
          )}
          {currentQuestion.exam && (
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--color-apple-muted)]">
              {currentQuestion.exam.sources.map((source) => (
                <Link
                  key={source.id}
                  className="underline underline-offset-2"
                  href={`/dashboard/study/${quiz.courseId}/${source.id}`}
                >
                  {source.title}
                  {source.page ? ` · ${source.page}쪽` : ""}
                </Link>
              ))}
            </div>
          )}

          {currentQuestion.kind === "multiple-choice" ? (
            <div className="mt-4 flex flex-col gap-2 sm:mt-5 sm:gap-2.5">
              {currentQuestion.choices.map((choice) => {
                const selected = value === choice.key;
                // 채점 후엔 정답·내가 고른 오답을 색으로 분리. 정답 = 액션색, 오답 선택 = urgent.
                const isCorrectChoice = isReviewing && currentGraded?.answer === choice.key;
                const isWrongSelected = isReviewing && selected && !currentGraded?.correct;
                return (
                  <label
                    key={choice.key}
                    className={[
                      "flex min-h-[52px] cursor-pointer items-start gap-3 rounded-[16px] border px-4 py-3 text-[14px] leading-[1.55] transition-all sm:rounded-[18px] sm:py-3.5",
                      isCorrectChoice
                        ? "border-[color:rgba(59,130,246,0.30)] bg-[color:rgba(59,130,246,0.10)] shadow-[0_10px_30px_rgba(59,130,246,0.12)]"
                        : isWrongSelected
                          ? "border-[color:rgba(255,59,48,0.24)] bg-[var(--color-urgent-soft)]"
                          : selected
                            ? "border-[color:rgba(59,130,246,0.14)] bg-[color:rgba(59,130,246,0.07)] shadow-[0_10px_30px_rgba(59,130,246,0.10)]"
                            : "border-[var(--color-apple-hairline)] bg-white/70 hover:border-[color:rgba(15,23,42,0.10)] hover:bg-[var(--color-apple-pearl)]",
                      isReviewing ? "cursor-default" : "",
                    ].join(" ")}
                  >
                    <input
                      type="radio"
                      name={`q-${currentQuestion.id}`}
                      value={choice.key}
                      checked={selected}
                      disabled={isReviewing || loading || confirming}
                      onChange={() =>
                        setAnswers((prev) => ({ ...prev, [currentQuestion.id]: choice.key }))
                      }
                      className="mt-1"
                    />
                    {/* Positional label: retry sessions shuffle the order, the key stays the answer. */}
                    <span className="wght-620 text-[var(--color-apple-ink)]">
                      {choiceLabel(currentQuestion.choices, choice.key)}.
                    </span>
                    <RichText
                      text={choice.text}
                      className="min-w-0 flex-1 break-keep wrap-anywhere text-[var(--color-apple-ink)]"
                    />
                  </label>
                );
              })}
            </div>
          ) : (
            <div className="mt-5">
              {currentQuestion.paper && currentQuestion.paper.format !== "text" ? (
                <PaperAnswerInput
                  paper={currentQuestion.paper}
                  value={value ?? ""}
                  disabled={isReviewing || loading || confirming}
                  correctAnswer={isReviewing ? currentGraded?.answer : undefined}
                  enterKeyHint={examMode ? "done" : "go"}
                  onEnter={(input) => {
                    if (examMode) input.blur();
                    else void onConfirm();
                  }}
                  onChange={(next) =>
                    setAnswers((prev) => ({ ...prev, [currentQuestion.id]: next }))
                  }
                />
              ) : currentQuestion.kind === "essay" ? (
                <textarea
                  value={value ?? ""}
                  disabled={isReviewing || loading || confirming}
                  onChange={(e) =>
                    setAnswers((prev) => ({
                      ...prev,
                      [currentQuestion.id]: e.target.value.slice(0, 4000),
                    }))
                  }
                  placeholder={currentQuestion.placeholder}
                  className="min-h-[180px] w-full rounded-[20px] border border-[var(--color-apple-hairline)] bg-white/70 px-4 py-4 text-[14px] leading-[1.65] text-[var(--color-apple-ink)] outline-none transition-colors placeholder:text-[var(--color-apple-muted)]/55 focus:border-[var(--color-apple-action)] disabled:bg-[var(--color-apple-pearl)]"
                  style={{ letterSpacing: "-0.012em" }}
                />
              ) : (
                <input
                  type="text"
                  value={value ?? ""}
                  disabled={isReviewing || loading || confirming}
                  // Phones: the keyboard's return key confirms (or closes the keyboard in exam
                  // mode); the confirm button sits behind the open keyboard.
                  enterKeyHint={examMode ? "done" : "go"}
                  onKeyDown={(e) => {
                    // Korean IME: Enter that ends a syllable composition is not a submit.
                    if (e.key !== "Enter" || isImeComposing(e.nativeEvent)) return;
                    e.preventDefault();
                    if (examMode) e.currentTarget.blur();
                    else void onConfirm();
                  }}
                  onChange={(e) =>
                    setAnswers((prev) => ({
                      ...prev,
                      [currentQuestion.id]: e.target.value.slice(0, 300),
                    }))
                  }
                  placeholder={currentQuestion.placeholder}
                  className="h-[52px] w-full rounded-full border border-[var(--color-apple-hairline)] bg-white/70 px-5 text-[14px] text-[var(--color-apple-ink)] outline-none transition-colors placeholder:text-[var(--color-apple-muted)]/55 focus:border-[var(--color-apple-action)] disabled:bg-[var(--color-apple-pearl)]"
                  style={{ letterSpacing: "-0.012em" }}
                />
              )}

              {!examMode && !isReviewing && !currentQuestion.paper && (
                <div className="mt-3 rounded-[16px] bg-[var(--color-apple-pearl)] px-4 py-3 text-[12.5px] leading-[1.55] text-[var(--color-apple-muted)]">
                  {currentQuestion.kind === "essay"
                    ? "완벽한 문장보다 핵심 포인트를 직접 정리하는 게 중요해요. 확인 누르면 빠진 포인트를 바로 보여줍니다."
                    : "자료에 나온 핵심 용어 그대로 적는지 확인해 보세요. 띄어쓰기·영문 표기도 같이 점검합니다."}
                </div>
              )}
            </div>
          )}

          {!examMode && currentQuestion.hint && !isReviewing && (
            <div className="mt-4">
              {shownHints[currentQuestion.id] ? (
                <div className="rounded-[18px] bg-[color:rgba(59,130,246,0.08)] p-4 text-[13px] leading-[1.6] text-[var(--color-apple-ink)]">
                  <span className="mr-1.5 text-[11px] wght-620 text-[var(--color-apple-action)]">
                    힌트
                  </span>
                  {currentQuestion.hint}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShownHints((prev) => ({ ...prev, [currentQuestion.id]: true }))}
                  className="inline-flex min-h-11 items-center pr-3 text-[13px] wght-560 text-[var(--color-apple-action)] hover:underline"
                >
                  힌트 보기
                </button>
              )}
            </div>
          )}

          {/* 채점 결과 — 확인 후에만 등장. correct·answer·explanation·evidence를 한 카드에. */}
          {isReviewing && currentGraded && (
            <>
              <div
                id={`grade-feedback-${currentQuestion.id}`}
                className="scroll-mb-[96px] md:scroll-mb-6"
              >
                <GradeFeedback
                  graded={currentGraded}
                  choices={
                    currentQuestion.kind === "multiple-choice" ? currentQuestion.choices : undefined
                  }
                />
              </div>
              {attemptId && currentGraded.submitted && (
                <SelfAssessmentControl
                  refreshOnChange={refreshOnSelfAssess}
                  quizId={quiz.id}
                  attemptId={attemptId}
                  questionId={currentQuestion.id}
                  correct={currentGraded.correct}
                  selfAssessed={currentGraded.selfAssessment?.accepted}
                  onChange={(r) => setStepResults((prev) => ({ ...prev, [r.questionId]: r }))}
                />
              )}
              <ReviewRatingControl
                key={`${quiz.id}:${currentQuestion.id}:${currentGraded.submitted}`}
                quizId={quiz.id}
                questionId={currentQuestion.id}
                correct={currentGraded.correct}
              />
            </>
          )}

          {stepError && (
            <p className="mt-4 text-[12.5px] wght-450 text-[var(--color-urgent-strong)]">
              {stepError}
            </p>
          )}

          {/* 액션 행 — 좌측 보조(이전·자료로) / 우측 주액션(확인·다음).
              휴대폰에서는 탭 바 바로 위에 붙어서 확인과 다음 문제가 같은 자리에 머문다.
              채점 결과가 길어져도 스크롤해서 버튼을 찾을 필요가 없다. */}
          <div className="sticky bottom-[calc(80px+env(safe-area-inset-bottom)+var(--jobs-dock-h,0px))] z-10 -mx-5 mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-apple-hairline)] bg-white/92 px-5 py-3 backdrop-blur-xl sm:-mx-6 sm:px-6 md:static md:mx-0 md:border-0 md:bg-transparent md:px-0 md:py-0 md:backdrop-blur-none print:hidden">
            {/* 좌측 — 보조 버튼 */}
            <div className="flex flex-wrap items-center gap-2">
              {stepIndex > 0 && (
                <button
                  type="button"
                  onClick={() => onJump(stepIndex - 1)}
                  disabled={confirming || loading}
                  className="inline-flex h-[44px] items-center justify-center whitespace-nowrap rounded-full bg-[var(--color-apple-pearl)] px-4 text-[13.5px] wght-560 text-[var(--color-apple-ink)] transition-colors hover:bg-white disabled:opacity-50"
                >
                  이전
                </button>
              )}
              {/* 채점 후 오답이면 "다시 답하기" — 그 문제만 재시도 (처음부터 X). */}
              {isReviewing && !currentGraded?.correct && (
                <button
                  type="button"
                  onClick={onRetry}
                  disabled={loading}
                  className="inline-flex h-[44px] items-center justify-center whitespace-nowrap rounded-full bg-[var(--color-apple-pearl)] px-4 text-[13.5px] wght-560 text-[var(--color-apple-ink)] transition-colors hover:bg-white disabled:opacity-50"
                >
                  다시 답하기
                </button>
              )}
            </div>

            {/* 우측 — 주액션(확인/다음) */}
            {examMode ? (
              <div className="flex gap-2">
                {!isLastStep && (
                  <button
                    type="button"
                    onClick={() => onJump(stepIndex + 1)}
                    disabled={loading}
                    className="inline-flex h-11 items-center whitespace-nowrap rounded-full bg-[var(--color-apple-pearl)] px-4 text-[13px] wght-560 text-[var(--color-apple-ink)] disabled:opacity-50"
                  >
                    다음 문제 →
                  </button>
                )}
                <button
                  type="button"
                  onClick={onRequestExamSubmit}
                  disabled={completedCount === 0 || loading}
                  className="inline-flex h-11 items-center whitespace-nowrap rounded-full bg-[var(--color-apple-action)] px-5 text-[14px] wght-560 text-on-accent hover:bg-[var(--color-apple-action-hover)] disabled:opacity-50"
                >
                  {loading ? "채점 중…" : "답안 제출"}
                </button>
              </div>
            ) : isReviewing ? (
              <button
                type="button"
                onClick={onNext}
                disabled={loading}
                className="inline-flex h-[44px] items-center justify-center whitespace-nowrap rounded-full bg-[var(--color-apple-action)] px-5 text-[14px] wght-560 text-on-accent transition-all duration-150 hover:bg-[var(--color-apple-action-hover)] disabled:opacity-50"
              >
                {loading
                  ? "채점 중…"
                  : isLastStep && remaining > 0
                    ? "미완료 문제로 →"
                    : isLastStep
                      ? "결과 보기"
                      : "다음 문제 →"}
              </button>
            ) : (
              <button
                type="button"
                onClick={onConfirm}
                disabled={!canConfirm}
                className="inline-flex h-[44px] items-center justify-center whitespace-nowrap rounded-full bg-[var(--color-apple-action)] px-5 text-[14px] wght-560 text-on-accent transition-all duration-150 hover:bg-[var(--color-apple-action-hover)] disabled:bg-surface-strong disabled:text-fg-muted"
              >
                {confirming ? "채점 중…" : "확인"}
              </button>
            )}
          </div>

          {/* "이 문제 이상해요" — 주액션과 분리해 작게 맨 아래. */}
          <div className="mt-3 flex justify-end print:hidden">
            <FeedbackTriggerButton
              targetType="quiz_item"
              targetId={quiz.id}
              quizQuestionIndex={stepIndex}
              label="이 문제 이상해요"
            />
          </div>
        </article>
      </div>
    </section>
  );
}

/**
 * 채점 후 정답·근거 카드. 객관식·단답형·서술형 모두 같은 컨테이너로 통일.
 */
function GradeFeedback({
  graded,
  choices,
}: {
  graded: StepGradeResult;
  choices?: Array<{ key: string }>;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={[
        "mt-5 rounded-[18px] border px-4 py-4 sm:px-5",
        graded.correct
          ? "border-[color:rgba(59,130,246,0.18)] bg-[color:rgba(59,130,246,0.05)]"
          : "border-[color:rgba(255,59,48,0.18)] bg-[var(--color-urgent-soft)]",
      ].join(" ")}
    >
      <div className="flex items-center gap-2">
        <span
          aria-hidden
          className={[
            "inline-flex h-6 w-6 items-center justify-center rounded-full text-[12px] wght-700",
            graded.correct
              ? "bg-[color:rgba(59,130,246,0.16)] text-[var(--color-apple-action)]"
              : "bg-[color:rgba(255,59,48,0.14)] text-[var(--color-urgent-strong)]",
          ].join(" ")}
        >
          {graded.correct ? "✓" : "✕"}
        </span>
        <p
          className={[
            "text-[14px] wght-620",
            graded.correct ? "text-[var(--color-apple-ink)]" : "text-[var(--color-urgent-strong)]",
          ].join(" ")}
          style={{ letterSpacing: "-0.012em" }}
        >
          {graded.rubricFeedback?.status === "unavailable"
            ? "세부 평가를 보류했어요"
            : graded.correct
              ? "맞았어요"
              : "이번엔 틀렸어요"}
        </p>
        {graded.llmPromoted && (
          <span
            className="ml-1 inline-flex items-center rounded-full bg-[var(--color-apple-action-soft)] px-2 py-0.5 text-[10.5px] wght-560 text-[var(--color-apple-action)]"
            style={{ letterSpacing: "-0.012em" }}
            title="정확한 표기는 다르지만 의미가 같아 정답으로 인정됐어요"
          >
            의미 인정
          </span>
        )}
        {graded.llmGraded && (
          <span
            className="ml-1 inline-flex items-center rounded-full bg-[var(--color-apple-action-soft)] px-2 py-0.5 text-[10.5px] wght-560 text-[var(--color-apple-action)]"
            title="자료의 모범답안과 필수 포인트를 기준으로 의미를 비교했어요"
          >
            서술 기준 채점
          </span>
        )}
        {graded.partial && (
          <span
            className="ml-auto inline-flex items-center rounded-full bg-white/70 px-2 py-0.5 text-[11px] wght-620 tabular-nums text-[var(--color-apple-muted)]"
            style={{ letterSpacing: "-0.012em" }}
          >
            {graded.partial.matchedParts.length}/{graded.partial.requiredCount} 맞음
          </span>
        )}
      </div>

      <ExamRubricFeedback feedback={graded.rubricFeedback} />
      {/* 복수 필수답 부분 채점 — 맞은 답·빠진 답을 색으로 분리해서 보여줌. */}
      {graded.partial &&
        (graded.partial.matchedParts.length > 0 || graded.partial.missingParts.length > 0) && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {graded.partial.matchedParts.map((p) => (
              <span
                key={`m-${p}`}
                className="inline-flex items-center gap-1 rounded-[9px] bg-[color:rgba(59,130,246,0.1)] px-2 py-1 text-[12.5px] wght-560 text-[var(--color-apple-action)]"
                style={{ letterSpacing: "-0.012em" }}
              >
                <span aria-hidden>✓</span>
                {p}
              </span>
            ))}
            {graded.partial.missingParts.map((p) => (
              <span
                key={`x-${p}`}
                className="inline-flex items-center gap-1 rounded-[9px] bg-[color:rgba(255,59,48,0.1)] px-2 py-1 text-[12.5px] wght-560 text-[var(--color-urgent-strong)]"
                style={{ letterSpacing: "-0.012em" }}
              >
                <span aria-hidden>✕</span>
                {p}
              </span>
            ))}
          </div>
        )}

      {/* 오답 이유 — "왜 틀렸는지"를 모범 답안보다 먼저. */}
      {!graded.correct && graded.whyWrong && (
        <div className="mt-3">
          <p className="text-[11px] wght-560 text-[var(--color-urgent-strong)]">왜 틀렸나요</p>
          <p
            className="mt-1.5 text-[13.5px] leading-[1.6] wght-450 text-[var(--color-apple-ink)]"
            style={{ letterSpacing: "-0.012em" }}
          >
            {graded.whyWrong}
          </p>
        </div>
      )}

      {graded.kind !== "multiple-choice" && (
        <div className="mt-3">
          <p className="text-[11px] wght-560 text-[var(--color-apple-muted)]">모범 답안</p>
          <p
            className="mt-1.5 text-[13.5px] leading-[1.6] wght-450 text-[var(--color-apple-ink)]"
            style={{ letterSpacing: "-0.012em" }}
          >
            {graded.answer}
          </p>
        </div>
      )}

      {graded.kind === "multiple-choice" && !graded.correct && (
        <p className="mt-2 text-[12.5px] wght-450 text-[var(--color-apple-muted)]">
          정답은{" "}
          <span className="wght-620 text-[var(--color-apple-ink)]">
            {choices ? choiceLabel(choices, graded.answer) : graded.answer}
          </span>{" "}
          였어요.
        </p>
      )}

      {graded.explanation && (
        <div className="mt-3">
          <p className="text-[11px] wght-560 text-[var(--color-apple-muted)]">풀이</p>
          <PaperSolution steps={graded.steps} trap={graded.trap} />
          <div
            className="mt-1.5 text-[13.5px] leading-[1.6] wght-450 text-[var(--color-apple-ink)]"
            style={{ letterSpacing: "-0.012em" }}
          >
            <RichText text={graded.explanation} />
          </div>
        </div>
      )}

      {graded.evidence && (
        <div className="mt-3 rounded-[12px] bg-white/70 px-3 py-2.5">
          <p className="text-[11px] wght-560 text-[var(--color-apple-muted)]">
            자료 근거{graded.evidencePage ? ` · p.${graded.evidencePage}` : ""}
          </p>
          <p
            className="mt-1.5 text-[12.5px] leading-[1.55] wght-450 text-[var(--color-apple-muted)]"
            style={{ letterSpacing: "-0.012em" }}
          >
            “{graded.evidence}”
          </p>
        </div>
      )}

      {graded.gradingNote && (
        <p
          className="mt-3 text-[11.5px] leading-[1.55] wght-450 text-[var(--color-apple-muted)]"
          style={{ letterSpacing: "-0.012em" }}
        >
          {graded.gradingNote}
        </p>
      )}
    </div>
  );
}

function ReviewRatingControl({
  quizId,
  questionId,
  correct,
}: {
  quizId: string;
  questionId: number;
  correct: boolean;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const [saving, setSaving] = useState<number | null>(null);
  const [ratingError, setRatingError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const options = [
    { rating: 1, label: "다시", hint: "곧 다시" },
    { rating: 2, label: "어려움", hint: "짧게" },
    { rating: 3, label: "보통", hint: "적정 간격" },
    { rating: 4, label: "쉬움", hint: "더 길게" },
  ] as const;

  async function rate(rating: 1 | 2 | 3 | 4) {
    if (saving !== null || selected !== null) return;
    setSaving(rating);
    setRatingError(null);
    try {
      const response = await fetch("/api/review/rate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ quizId, questionId, rating }),
      });
      const json = (await response.json()) as { ok: boolean; error?: string };
      if (!json.ok) throw new Error(json.error ?? "복습 일정을 저장하지 못했어요.");
      setSelected(rating);
    } catch (error) {
      setRatingError(error instanceof Error ? error.message : "복습 일정을 저장하지 못했어요.");
    } finally {
      setSaving(null);
    }
  }

  const selectedOption = options.find((option) => option.rating === selected);

  // 기본은 한 줄로 접어 둔다. 고르고 싶을 때만 펼쳐서 채점 결과와 다음 버튼 사이를 짧게 유지.
  if (!open && selected === null) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-expanded={false}
        className="mt-3 flex min-h-[44px] w-full items-center justify-between gap-3 rounded-[14px] border border-[var(--color-apple-hairline)] bg-[var(--color-apple-pearl)]/55 px-4 text-left transition-colors hover:bg-white print:hidden"
      >
        <span className="text-[13px] wght-560 text-[var(--color-apple-ink)]">
          기억 난이도 고르기
        </span>
        <span className="text-[11.5px] text-[var(--color-apple-muted)]">
          {correct ? "다음 복습 간격을 정해요 ›" : "틀렸다면 ‘다시’를 권장해요 ›"}
        </span>
      </button>
    );
  }

  return (
    <div className="mt-3 rounded-[16px] border border-[var(--color-apple-hairline)] bg-[var(--color-apple-pearl)]/55 p-3 print:hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
        <p className="text-[13px] wght-620 text-[var(--color-apple-ink)]">
          {selectedOption ? `기억 난이도 ${selectedOption.label}` : "답을 떠올리기 어땠나요?"}
        </p>
        <p className="text-[11.5px] text-[var(--color-apple-muted)]">
          {selected
            ? "다음 복습 일정에 반영했어요"
            : correct
              ? "고르면 바로 저장돼요"
              : "틀렸다면 ‘다시’를 권장해요"}
        </p>
      </div>
      {selected === null && (
        <div className="mt-2.5 grid grid-cols-4 gap-1.5">
          {options.map((option) => (
            <button
              key={option.rating}
              type="button"
              onClick={() => rate(option.rating)}
              disabled={saving !== null}
              className={[
                "min-h-[48px] rounded-[12px] border border-[var(--color-apple-hairline)] bg-white px-1 py-1.5 text-center text-[var(--color-apple-ink)] transition-all hover:border-[color:rgba(59,130,246,0.28)] disabled:cursor-default",
                saving === option.rating ? "opacity-60" : "",
              ].join(" ")}
            >
              <span className="block text-[12.5px] wght-620">
                {saving === option.rating ? "저장 중…" : option.label}
              </span>
              <span className="text-[10.5px] text-[var(--color-apple-muted)]">{option.hint}</span>
            </button>
          ))}
        </div>
      )}
      {ratingError && (
        <p className="mt-2 px-1 text-[11.5px] text-[var(--color-urgent-strong)]">{ratingError}</p>
      )}
    </div>
  );
}

/**
 * 모바일·iPad용 sticky 미니맵 — step-by-step 버전.
 * MobileMinimap을 step 상태 기반으로 다시 짠 버전.
 */
function StepMinimapMobile({
  quiz,
  stepIndex,
  stepResults,
  examAnswers,
  flagged,
  onJump,
  progress,
  remaining,
}: {
  quiz: QuizSolveView;
  stepIndex: number;
  stepResults: Record<number, StepGradeResult>;
  flagged: Record<number, boolean>;
  examAnswers?: Record<number, string>;
  onJump: (index: number) => void;
  progress: number;
  remaining: number;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="rounded-[14px] border border-[var(--color-apple-hairline)] bg-white/95 px-3 py-2.5 shadow-[0_4px_16px_rgba(15,23,42,0.04)] backdrop-blur-md md:hidden">
      <div className="flex items-center justify-between gap-3">
        <p
          className="text-[14px] leading-none wght-620 tabular-nums text-[var(--color-apple-ink)]"
          style={{ letterSpacing: "-0.016em" }}
        >
          {stepIndex + 1} / {quiz.total}
        </p>
        <p className="flex-1 text-[11.5px] wght-450 text-[var(--color-apple-muted)]">
          {examAnswers
            ? `미응답 ${remaining}문제`
            : remaining === 0
              ? "모두 풀어봤어요"
              : `남은 ${remaining}문제`}
        </p>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          aria-label={expanded ? "문제 목록 접기" : "문제 목록 펴기"}
          className="-mr-1 inline-flex min-h-11 items-center gap-1 rounded-full bg-[var(--color-apple-pearl)] px-3 text-[11px] wght-560 text-[var(--color-apple-ink)] transition-colors hover:bg-white"
        >
          {expanded ? "접기" : "전체 보기"}
          <svg
            width="8"
            height="8"
            viewBox="0 0 8 8"
            fill="none"
            aria-hidden
            className={expanded ? "rotate-180 transition-transform" : "transition-transform"}
          >
            <title>문제 목록 펼침 표시</title>
            <path
              d="M1.5 3l2.5 2.5L6.5 3"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </div>
      <div
        role="progressbar"
        aria-label="문제 풀이 진행률"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress}
        className="mt-1.5 h-1 overflow-hidden rounded-full bg-[var(--color-apple-pearl)]"
      >
        <div
          className="h-full rounded-full bg-[var(--color-apple-action)] transition-[width] duration-300"
          style={{ width: `${progress}%` }}
        />
      </div>
      {expanded && (
        <div className="mt-3 grid grid-cols-6 gap-1.5 sm:grid-cols-8">
          {quiz.questions.map((q, index) => {
            const graded = stepResults[q.id];
            const answeredHere = examAnswers && isAnswered(q, examAnswers[q.id]);
            const isCurrent = index === stepIndex;
            const isFlagged = Boolean(flagged[q.id]);
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => {
                  setExpanded(false);
                  onJump(index);
                }}
                aria-label={`${index + 1}번 문제${graded ? (graded.correct ? ", 정답" : ", 오답") : answeredHere ? ", 답변 입력" : ", 미완료"}${isFlagged ? ", 헷갈림 표시" : ""}`}
                aria-current={isCurrent ? "step" : undefined}
                className={[
                  "inline-flex aspect-square w-full items-center justify-center rounded-[8px] border text-[11.5px] wght-560 tabular-nums transition-colors",
                  graded
                    ? graded.correct
                      ? "border-[color:rgba(59,130,246,0.14)] bg-[color:rgba(59,130,246,0.10)] text-[var(--color-apple-action)]"
                      : "border-[color:rgba(255,59,48,0.20)] bg-[var(--color-urgent-soft)] text-[var(--color-urgent-strong)]"
                    : answeredHere
                      ? "border-[var(--color-apple-action)]/20 bg-[var(--color-apple-action)]/10 text-[var(--color-apple-action)]"
                      : "border-[var(--color-apple-hairline)] bg-white text-[var(--color-apple-muted)]",
                  isCurrent ? "ring-2 ring-[var(--color-apple-action)] ring-offset-1" : "",
                  isFlagged ? "ring-2 ring-[color:rgba(255,159,10,0.20)]" : "",
                ].join(" ")}
              >
                {index + 1}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function MetaStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline gap-1.5">
      <dt className="wght-450">{label}</dt>
      <dd className="wght-620 tabular-nums text-[var(--color-apple-ink)]">{value}</dd>
    </div>
  );
}

function isAnswered(question: QuizSolveView["questions"][number], value?: string): boolean {
  if (!value) return false;
  if (question.kind === "multiple-choice")
    return value === "A" || value === "B" || value === "C" || value === "D";
  return value.trim().length > 0;
}

function getMaterialPath(quiz: QuizSolveView): string {
  if (!quiz.materialId) return "/dashboard/study";
  const slug = quiz.courseName ?? "자료";
  return `/dashboard/study/${encodeURIComponent(slug)}/${quiz.materialId}`;
}

function ResultSection({
  quiz,
  result,
  durationLabel,
  continueHref,
}: {
  quiz: QuizSolveView;
  result: SubmitOk;
  durationLabel: string;
  continueHref?: string;
}) {
  const merged: ResultQuestion[] = quiz.questions.flatMap((question) => {
    const graded = result.results.find((item) => item.questionId === question.id);
    if (!graded) return [];
    return [
      {
        id: question.id,
        kind: graded.kind,
        topic: question.topic,
        stem: question.stem,
        passage: question.passage,
        visual: question.visual,
        figure: question.paper ? itemFigure(question.paper) : undefined,
        steps: graded.steps,
        trap: graded.trap,
        choices: question.kind === "multiple-choice" ? question.choices : null,
        answer: graded.answer,
        submitted: graded.submitted,
        correct: graded.correct,
        explanation: graded.explanation,
        evidence: graded.evidence ?? "",
        evidencePage: graded.evidencePage ?? null,
        gradingNote: graded.gradingNote,
        examPoints: graded.examPoints,
        rubricFeedback: graded.rubricFeedback,
        partial: graded.partial,
        whyWrong: graded.whyWrong,
        llmGraded: graded.llmGraded,
        selfAssessment: graded.selfAssessment,
      },
    ];
  });

  return (
    <QuizResultView
      title={`점수 · ${quiz.title}`}
      score={result.score}
      total={result.total}
      questions={merged}
      watermark={result.watermark}
      materialId={quiz.materialId}
      courseName={quiz.courseName}
      quizId={quiz.id}
      attemptId={result.attemptId}
      durationLabel={durationLabel}
      continueHref={continueHref}
    />
  );
}

/* ── 진행상황 초안 (sessionStorage) ──────────────────────────────
 * 풀던 퀴즈를 떠났다 와도 답·진행을 복원. sessionStorage라 탭 닫으면 자연 소멸.
 * 채점 완료(result) 시 clear → 같은 퀴즈를 다시 풀면 처음부터.
 */
interface QuizDraft {
  mode?: SolveMode;
  submissionId?: string;
  shownHints?: Record<number, boolean>;
  answers: Record<number, string>;
  flagged: Record<number, boolean>;
  stepResults: Record<number, StepGradeResult>;
  stepIndex: number;
  startedAt: number;
  attemptId?: string | null;
}

function readDraft(key: string): QuizDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as QuizDraft;
    // 최소 형태 검증 — 손상된 초안은 무시.
    if (typeof parsed !== "object" || parsed === null) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeDraft(key: string, draft: QuizDraft): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(key, JSON.stringify(draft));
  } catch {
    // 용량 초과·프라이빗 모드 등 — 저장 실패해도 풀이는 계속.
  }
}

function clearDraft(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // no-op
  }
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;

  if (h > 0) return `${h}시간 ${m}분`;
  if (m > 0) return `${m}분 ${s === 0 ? "" : `${s}초`}`.trim();
  return `${s}초`;
}
