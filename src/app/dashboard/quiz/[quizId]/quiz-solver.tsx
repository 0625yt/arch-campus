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
import ui from "@/components/group.module.css";
import { BackLink } from "@/components/page-header";
import { QuizQuestionPrompt } from "@/components/quiz-passage";
import { RichText } from "@/components/rich-text";
import { isPickQuestion, SelfAssessmentControl } from "@/components/self-assessment-control";
import { formatShortAnswer } from "@/lib/answer-display";
import { clientErrorMessage } from "@/lib/client-error";
import { archButton } from "@/lib/course-arch";
import type { QuizSolveView } from "@/lib/data/quizzes";
import { itemFigure } from "@/lib/exam-paper/view";
import { isImeComposing } from "@/lib/ime";
import { clearDraft, draftForQuestions, readDraft, writeDraft } from "@/lib/quiz-draft";
import { explainRequest } from "@/lib/quiz-question-text";
import styles from "./quiz.module.css";
import { choiceLabel, QuizResultView, type ResultQuestion } from "./quiz-result-view";
import { QuizSourceActions } from "./quiz-source-actions";

const BLUE = archButton("blue") as React.CSSProperties;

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
  /** "헷갈리면 표시"를 누르고 푼 문제. */
  unsure?: boolean;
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
  gradingSkipped?: boolean;
  /** This question was already judged: whether the first answer, the one that counts, was right. */
  countedCorrect?: boolean;
  /** Whether the answer that counts was marked unsure. */
  unsure?: boolean;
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
  continueLabel?: string;
};

const subscribeToHydration = () => () => {};
const clientIsReady = () => true;
const serverIsReady = () => false;

export function QuizSolver({
  quiz,
  scope = "quiz",
  practiceNotes,
  continueHref,
  continueLabel,
}: SolverProps) {
  const ready = useSyncExternalStore(subscribeToHydration, clientIsReady, serverIsReady);
  const [restarts, setRestarts] = useState(0);
  if (!ready)
    return (
      <Header
        quiz={quiz}
        answeredCount={0}
        flaggedCount={0}
        elapsedLabel="0분"
        inReview={scope !== "quiz"}
      />
    );

  const draftKey = `arch-quiz-draft:${quiz.id}${scope === "quiz" ? "" : `:${scope}`}`;
  const scopeKey =
    scope === "quiz" ? draftKey : `${draftKey}:${quiz.questions.map((q) => q.id).join(",")}`;
  return (
    <QuizSession
      key={`${scopeKey}#${restarts}`}
      quiz={quiz}
      scope={scope}
      practiceNotes={practiceNotes}
      draftKey={draftKey}
      onRestart={() => {
        clearDraft(draftKey);
        setRestarts((count) => count + 1);
      }}
      continueHref={continueHref}
      continueLabel={continueLabel}
    />
  );
}

function QuizSession({
  quiz,
  scope,
  practiceNotes,
  draftKey,
  continueHref,
  continueLabel,
  onRestart,
}: SolverProps & { draftKey: string; onRestart: () => void }) {
  const router = useRouter();
  const [draft] = useState(() => {
    const saved = readDraft<StepGradeResult>(draftKey, scope === "quiz");
    // A review pile shrinks as its questions are answered: keep what belongs to the rest.
    return saved && scope !== "quiz"
      ? draftForQuestions(
          saved,
          quiz.questions.map((question) => question.id),
        )
      : saved;
  });
  const resumed = draft !== null && Object.keys(draft.answers).length > 0;
  const [restartDialogOpen, setRestartDialogOpen] = useState(false);
  const [mode, setMode] = useState<SolveMode>(
    scope === "quiz" && draft?.mode === "exam" ? "exam" : "practice",
  );

  const [phase, setPhase] = useState<"solve" | "result">("solve");
  // 자료를 보러 나가거나 탭을 닫았다 와도 답·진행이 유지되게 이 기기의 초안에서 복원.
  const [answers, setAnswers] = useState<Record<number, string>>(() => draft?.answers ?? {});
  const [shownHints, setShownHints] = useState<Record<number, boolean>>(
    () => draft?.shownHints ?? {},
  );
  const [flagged, setFlagged] = useState<Record<number, boolean>>(() => draft?.flagged ?? {});
  const [result, setResult] = useState<SubmitOk | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [startedAt, setStartedAt] = useState<number>(() => Date.now() - (draft?.elapsedMs ?? 0));
  const [elapsedLabel, setElapsedLabel] = useState("0분");
  /** What is left of the chosen limit; null without one or once it has run out. */
  const [timeLeft, setTimeLeft] = useState<string | null>(null);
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
  /** Exam mode only. null: no limit. */
  const [limitMinutes, setLimitMinutes] = useState(draft?.limitMinutes ?? null);
  const [timeUp, setTimeUp] = useState(false);
  const questionRefs = useRef<Record<number, HTMLElement | null>>({});

  // 진행상황을 이 기기에 자동 저장 — 탭을 닫았다 와도 복원.
  // 채점이 끝나 result phase로 가면 초안을 지운다(같은 퀴즈 재시작 시 깨끗하게).
  useEffect(() => {
    if (phase === "result") {
      clearDraft(draftKey);
      return;
    }
    const save = () =>
      writeDraft(draftKey, {
        mode,
        submissionId,
        answers,
        flagged,
        shownHints,
        stepResults,
        stepIndex,
        elapsedMs: Date.now() - startedAt,
        limitMinutes,
        attemptId,
      });
    save();
    // Reading a question changes no answer, so an exam saves its time as it passes. Otherwise a
    // reload would hand it back.
    if (mode !== "exam") return;
    const timer = window.setInterval(save, 5000);
    window.addEventListener("pagehide", save);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pagehide", save);
      save();
    };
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
    limitMinutes,
    attemptId,
  ]);

  useEffect(() => {
    if (phase === "result") resultRef.current?.focus();
  }, [phase]);

  useEffect(() => {
    if (phase !== "solve") return;
    const limitMs = mode === "exam" && limitMinutes ? limitMinutes * 60_000 : null;
    let announced = false;
    const updateElapsed = () => {
      const elapsed = Date.now() - startedAt;
      setElapsedLabel(formatDuration(elapsed));
      setTimeLeft(
        limitMs !== null && elapsed < limitMs ? `${formatDuration(limitMs - elapsed)} 남음` : null,
      );
      if (limitMs !== null && elapsed >= limitMs && !announced) {
        announced = true;
        setTimeUp(true);
        setSubmitDialogOpen(true);
      }
    };
    updateElapsed();
    const timer = window.setInterval(updateElapsed, 1000);
    return () => window.clearInterval(timer);
  }, [phase, startedAt, mode, limitMinutes]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      // A review session belongs to 복습, so Escape does not send it to the material.
      if (
        e.key !== "Escape" ||
        submitDialogOpen ||
        restartDialogOpen ||
        !quiz.materialId ||
        scope !== "quiz"
      )
        return;
      // Escape belongs to the IME, the text field or the open dialog, not to page navigation.
      if (e.isComposing || document.querySelector('[aria-modal="true"]')) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      router.push(getMaterialPath(quiz));
    }
    // Capture phase: runs before a dialog's own Escape handler removes it from the DOM.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [quiz, router, scope, submitDialogOpen, restartDialogOpen]);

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
        unsureIds: quiz.questions.filter((q) => flagged[q.id]).map((q) => q.id),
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
        timeLeft={timeLeft}
        folded={folded}
        inReview={scope !== "quiz"}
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
            <fieldset className={styles.modes}>
              <legend className="sr-only">풀이 방식</legend>
              {(
                [
                  ["practice", "한 문제씩 확인"],
                  ["exam", "시험처럼 풀기"],
                ] as const
              ).map(([option, label]) => (
                <label key={option}>
                  <input
                    type="radio"
                    className={styles.cover}
                    name="quiz-mode"
                    checked={mode === option}
                    onChange={() => {
                      setMode(option);
                      setStartedAt(Date.now());
                    }}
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
          {canChooseMode && mode === "exam" && (
            <div>
              <p id="quiz-limit-label" className="mb-2 text-[13px] wght-620 text-fg">
                제한 시간
              </p>
              <fieldset className={styles.modes} aria-labelledby="quiz-limit-label">
                {[null, 10, 20, 30, 60].map((minutes) => (
                  <label key={minutes ?? "none"}>
                    <input
                      type="radio"
                      className={styles.cover}
                      name="quiz-limit"
                      checked={limitMinutes === minutes}
                      onChange={() => {
                        setLimitMinutes(minutes);
                        setStartedAt(Date.now());
                      }}
                    />
                    {minutes ? `${minutes}분` : "없음"}
                  </label>
                ))}
              </fieldset>
            </div>
          )}
        </div>
      )}

      {phase === "solve" && resumed && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 text-[14px] text-sub print:hidden">
          <p>지난번에 풀던 곳부터 이어져요</p>
          <button
            type="button"
            onClick={() => setRestartDialogOpen(true)}
            disabled={loading}
            className="min-h-11 wght-560 text-fg disabled:opacity-50"
          >
            처음부터
          </button>
        </div>
      )}

      {(mode === "practice" || phase === "result") && practiceNotes}

      {phase === "solve" && (
        <SolveSection
          timeLeft={timeLeft}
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
          refreshOnSelfAssess={(scope === "quiz" || scope === "wrong") && !continueHref}
          moveCards={scope === "review" || scope === "loop"}
        />
      )}

      {phase === "result" && result && (
        <div ref={resultRef} tabIndex={-1} className="scroll-mt-6 outline-none">
          <ResultSection
            quiz={quiz}
            result={result}
            durationLabel={elapsedLabel}
            continueHref={continueHref}
            continueLabel={continueLabel}
          />
        </div>
      )}
      <ConfirmDialog
        open={submitDialogOpen}
        title={timeUp ? "시간이 다 됐어요. 제출할까요?" : "답안을 제출할까요?"}
        description={
          answered.length === quiz.total
            ? "제출하면 정답과 해설을 확인할 수 있어요."
            : `미응답 ${quiz.total - answered.length}문제는 0점으로 채점돼요.`
        }
        focusCancel
        cancelLabel="계속 풀기"
        confirmLabel="답안 제출"
        onConfirm={onSubmit}
        onClose={() => {
          setSubmitDialogOpen(false);
          setTimeUp(false);
        }}
      />
      <ConfirmDialog
        open={restartDialogOpen}
        title="처음부터 다시 풀까요?"
        description="지금까지 고른 답이 지워져요. 이미 채점된 문제는 풀이 기록에 남아요."
        focusCancel
        cancelLabel="이어서 풀기"
        confirmLabel="처음부터"
        onConfirm={onRestart}
        onClose={() => setRestartDialogOpen(false)}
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
  timeLeft = null,
  folded = false,
  inReview = false,
  modeLabel,
}: {
  quiz: QuizSolveView;
  answeredCount: number;
  flaggedCount: number;
  elapsedLabel: string;
  timeLeft?: string | null;
  /** One line (way back, title, time) while solving; the counts are in the progress card. */
  folded?: boolean;
  /** The review pages have their own way back and page title. */
  inReview?: boolean;
  modeLabel?: string;
}) {
  const Title = inReview ? "h2" : "h1";
  if (folded)
    return (
      <header className="mb-3 flex min-h-11 items-center gap-3">
        {quiz.materialId && !inReview && (
          <BackLink href={getMaterialPath(quiz)} label="자료" className="shrink-0" />
        )}
        <div className="min-w-0 flex-1">
          <Title className="break-keep text-[15px] leading-snug wght-600 text-fg">
            {quiz.title}
          </Title>
          <p className="text-[13px] text-fg-muted">
            {/* A running limit already shows in the bar that stays on screen. */}
            {timeLeft && modeLabel ? (
              modeLabel
            ) : (
              <>
                {modeLabel ? `${modeLabel}, ` : ""}
                <span className="tabular-nums">{elapsedLabel}</span>
              </>
            )}
          </p>
        </div>
      </header>
    );
  return (
    <header className="mb-4 fade-up sm:mb-6">
      {quiz.materialId && !inReview && (
        <BackLink href={getMaterialPath(quiz)} label="자료" className="mb-4" />
      )}
      <p className="text-[13px] wght-450 text-[var(--color-apple-muted)]">
        {quiz.total}문제, {quiz.difficulty}
      </p>
      <Title
        className="mt-1 break-keep text-[24px] leading-tight wght-700 text-fg sm:text-[30px]"
        style={{ letterSpacing: "-0.04em" }}
      >
        {quiz.title}
      </Title>
      {/* Phones already have these counts in the progress card right below. */}
      <dl className="mt-3 hidden flex-wrap gap-x-4 gap-y-1 sm:flex text-[13px] text-[var(--color-apple-muted)]">
        <MetaStat label="푼 문제" value={`${answeredCount}/${quiz.total}`} />
        <MetaStat label="헷갈림" value={`${flaggedCount}개`} />
        <MetaStat label={timeLeft ? "제한 시간" : "걸린 시간"} value={timeLeft ?? elapsedLabel} />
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
  timeLeft,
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
  moveCards = false,
}: {
  timeLeft: string | null;
  refreshOnSelfAssess?: boolean;
  /** A review session: each answered question leaves today's queue as the student moves on. */
  moveCards?: boolean;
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

  const shownQuestion = useRef(currentQuestion?.id);

  // 현재 step이 바뀌면 오류를 지우고 새 문제의 시작점으로 이동한다.
  // 정답 근거를 읽고 아래쪽에서 "다음"을 누른 뒤 같은 스크롤 위치에 남는 문제를 막는다.
  useEffect(() => {
    setStepError(null);
    if (shownQuestion.current === currentQuestion?.id) return;
    shownQuestion.current = currentQuestion?.id;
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
      const body = {
        answer,
        attemptId: attemptId ?? undefined,
        unsure: flagged[currentQuestion.id] || undefined,
      };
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
    // The last question's card moves with the final submit, which also covers a failed call here.
    const judged = currentGraded && (!currentGraded.gradingSkipped || currentGraded.selfAssessment);
    if (moveCards && judged && !isLastStep)
      void fetch("/api/review/rate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          quizId: quiz.id,
          questionId: currentGraded.questionId,
          answeredCorrectly: currentGraded.countedCorrect ?? currentGraded.correct,
          unsure: currentGraded.unsure || undefined,
        }),
        keepalive: true,
      }).catch(() => {});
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

  // 채점 결과를 지워 이 문제를 다시 풀게 한다. 정답을 이미 봤으니 연습이고,
  // 점수와 복습 일정은 처음 답 기준 그대로다.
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
      <aside className="fade-up sticky top-0 z-20 md:relative md:top-6 md:z-auto md:self-start">
        <StepMinimapMobile
          quiz={quiz}
          stepIndex={stepIndex}
          stepResults={stepResults}
          examAnswers={examMode ? answers : undefined}
          flagged={flagged}
          onJump={onJump}
          progress={progress}
          remaining={remaining}
          timeLeft={timeLeft}
        />

        <div className="hidden md:block">
          <p className="text-[14px] text-sub">점검 현황</p>
          <p
            className="mt-3 text-[30px] leading-none wght-620 text-[var(--color-apple-ink)]"
            style={{ letterSpacing: "-0.024em" }}
          >
            {progress}%
          </p>
          <p className="mt-2 break-keep text-[13px] leading-[1.55] text-[var(--color-apple-muted)]">
            {examMode
              ? `답변 ${completedCount}문제, 미응답 ${remaining}문제${timeLeft ? `, ${timeLeft}` : ""}`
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
              className="h-full rounded-full bg-action transition-[width] duration-500 ease-out"
              style={{ width: `${progress}%` }}
            />
          </div>

          {/* 6열 그리드 — 현재 step은 진한 액션색 ring, 정답은 차분한 액션 tint,
              오답은 urgent tint, 미답은 회색. 사용자가 어디까지 왔는지 한눈에. */}
          <div className={`mt-6 ${styles.jump}`}>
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
                  data-state={
                    graded
                      ? graded.correct
                        ? "right"
                        : "wrong"
                      : answeredHere
                        ? "answered"
                        : undefined
                  }
                  data-flagged={isFlagged || undefined}
                >
                  {index + 1}
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      {/* 우측 — 현재 step 하나만 노출. ref는 부모가 기대하는 questionRefs 그대로 채워둠
          (다른 화면에서 ID로 찾을 수 있게). */}
      <div className="flex flex-col gap-5">
        <article
          ref={(node) => {
            questionRefs.current[currentQuestion.id] = node;
          }}
          className="fade-up scroll-mt-44 md:scroll-mt-28"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <p className="min-w-0 flex-1 break-keep self-center text-[14px] text-sub wrap-anywhere">
              <span className="sr-only">
                {stepIndex + 1} / {quiz.total} ·{" "}
              </span>
              {currentQuestion.topic}, {currentQuestion.difficulty}
              {currentQuestion.exam &&
                `, 안내문 ${currentQuestion.exam.number}번, ${currentQuestion.exam.points}점, ${currentQuestion.exam.answerFormat}`}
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
                "inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-full px-4 text-[14px] wght-560 transition-colors disabled:opacity-50",
                flagged[currentQuestion.id]
                  ? "bg-[#ffa733] text-[#3a1f00]"
                  : "bg-group text-sub hover:text-fg",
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
              className={styles.prompt}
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
                  {source.page ? `, ${source.page}쪽` : ""}
                </Link>
              ))}
            </div>
          )}

          {currentQuestion.kind === "multiple-choice" ? (
            <div className={styles.choices}>
              {currentQuestion.choices.map((choice) => {
                const selected = value === choice.key;
                // 채점 후엔 정답·내가 고른 오답을 색으로 분리. 정답 = 액션색, 오답 선택 = urgent.
                const isCorrectChoice = isReviewing && currentGraded?.answer === choice.key;
                const isWrongSelected = isReviewing && selected && !currentGraded?.correct;
                return (
                  <label
                    key={choice.key}
                    className={styles.choice}
                    data-done={isReviewing || undefined}
                    data-state={
                      isCorrectChoice
                        ? "right"
                        : isWrongSelected
                          ? "wrong"
                          : selected
                            ? "picked"
                            : undefined
                    }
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
                      className={styles.cover}
                    />
                    {/* Positional label: retry sessions shuffle the order, the key stays the answer. */}
                    <b>{choiceLabel(currentQuestion.choices, choice.key)}</b>
                    <RichText
                      text={choice.text}
                      className="min-w-0 flex-1 break-keep wrap-anywhere"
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
                  className={`${styles.input} min-h-[200px] px-5 py-4`}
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
                  className={`${styles.input} h-[60px] px-5`}
                />
              )}

              {!examMode && !isReviewing && !currentQuestion.paper && (
                <p className="mt-3 break-keep px-1 text-[14px] leading-[1.55] text-sub">
                  {currentQuestion.kind === "essay"
                    ? "완벽한 문장보다 핵심 포인트를 직접 정리하는 게 중요해요. 확인 누르면 빠진 포인트를 바로 보여줍니다."
                    : "자료에 나온 핵심 용어 그대로 적는지 확인해 보세요. 띄어쓰기와 영문 표기도 같이 살펴보세요."}
                </p>
              )}
            </div>
          )}

          {!examMode && currentQuestion.hint && !isReviewing && (
            <div className="mt-4">
              {shownHints[currentQuestion.id] ? (
                <div className="rounded-[20px] bg-group px-5 py-4 text-[15px] leading-[1.6] text-[var(--color-apple-ink)]">
                  <span className="mr-1.5 wght-620">힌트</span>
                  {currentQuestion.hint}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShownHints((prev) => ({ ...prev, [currentQuestion.id]: true }))}
                  className="inline-flex min-h-11 items-center pr-3 text-[15px] wght-560 text-sub hover:text-fg"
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
                  isPaper={Boolean(currentQuestion.paper)}
                  actions={
                    quiz.materialId && (
                      <QuizSourceActions
                        key={currentQuestion.id}
                        quizId={quiz.id}
                        questionId={currentQuestion.id}
                        page={currentGraded.evidencePage}
                        question={explainRequest({
                          ...currentGraded,
                          stem: currentQuestion.stem,
                          passage: currentQuestion.passage,
                          figure: currentQuestion.paper && itemFigure(currentQuestion.paper),
                          choices:
                            currentQuestion.kind === "multiple-choice"
                              ? currentQuestion.choices
                              : null,
                        })}
                      />
                    )
                  }
                />
              </div>
              {currentGraded.countedCorrect !== undefined && (
                <p className="mt-3 break-keep px-1 text-[14px] text-sub">
                  다시 답한 건 연습이에요. 점수와 복습은 처음 답으로 정해져요.
                </p>
              )}
              {attemptId &&
                currentGraded.submitted &&
                currentGraded.countedCorrect === undefined && (
                  <SelfAssessmentControl
                    refreshOnChange={refreshOnSelfAssess}
                    quizId={quiz.id}
                    attemptId={attemptId}
                    questionId={currentQuestion.id}
                    correct={currentGraded.correct}
                    selfAssessed={currentGraded.selfAssessment?.accepted}
                    isPick={isPickQuestion(currentQuestion.kind, currentQuestion.paper?.format)}
                    onChange={(r) =>
                      // The self-assess response has no worked solution; keep the graded one.
                      setStepResults((prev) => ({
                        ...prev,
                        [r.questionId]: {
                          ...r,
                          steps: prev[r.questionId]?.steps,
                          trap: prev[r.questionId]?.trap,
                        },
                      }))
                    }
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
              답을 고른 뒤에만 탭 바 위에 붙는다. 고르기 전에 붙으면 아래쪽 보기를 가린다. */}
          <div
            data-docked={isReviewing || isAnswered(currentQuestion, value) || undefined}
            className="-mx-5 mt-4 flex flex-wrap items-center justify-between gap-2 bg-[linear-gradient(transparent,var(--color-bg)_14px)] px-5 pb-3 pt-5 data-docked:sticky data-docked:bottom-0 data-docked:z-10 sm:-mx-6 sm:px-6 md:static! md:mx-0 md:border-0 md:bg-none md:px-0 md:py-0 print:hidden"
          >
            {/* 좌측 — 보조 버튼 */}
            <div className="flex flex-wrap items-center gap-2">
              {stepIndex > 0 && (
                <button
                  type="button"
                  onClick={() => onJump(stepIndex - 1)}
                  disabled={confirming || loading}
                  className="inline-flex h-[50px] items-center justify-center whitespace-nowrap rounded-[18px] bg-group px-5 text-[15px] wght-560 text-fg disabled:opacity-50"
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
                  className="inline-flex h-[50px] items-center justify-center whitespace-nowrap rounded-[18px] bg-group px-5 text-[15px] wght-560 text-fg disabled:opacity-50"
                >
                  다시 답하기
                </button>
              )}
            </div>

            {/* 우측 — 주액션(확인/다음) */}
            {examMode ? (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onRequestExamSubmit}
                  disabled={completedCount === 0 || loading}
                  className={
                    isLastStep
                      ? `${ui.stone} ${styles.main}`
                      : "inline-flex h-[50px] items-center whitespace-nowrap rounded-[18px] bg-group px-5 text-[15px] wght-560 text-fg disabled:opacity-50"
                  }
                  style={isLastStep ? BLUE : undefined}
                >
                  {loading ? "채점 중…" : "답안 제출"}
                </button>
                {!isLastStep && (
                  <button
                    type="button"
                    onClick={() => onJump(stepIndex + 1)}
                    disabled={loading}
                    className={`${ui.stone} ${styles.main}`}
                    style={BLUE}
                  >
                    다음 문제
                  </button>
                )}
              </div>
            ) : isReviewing ? (
              <button
                type="button"
                onClick={onNext}
                disabled={loading}
                className={`${ui.stone} ${styles.main}`}
                style={BLUE}
              >
                {loading
                  ? "채점 중…"
                  : isLastStep && remaining > 0
                    ? "미완료 문제로"
                    : isLastStep
                      ? "결과 보기"
                      : "다음 문제"}
              </button>
            ) : (
              <button
                type="button"
                onClick={onConfirm}
                disabled={!canConfirm}
                className={`${ui.stone} ${styles.main}`}
                style={BLUE}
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
  isPaper,
  actions,
}: {
  graded: StepGradeResult;
  choices?: Array<{ key: string }>;
  isPaper: boolean;
  actions?: ReactNode;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={["mt-4 rounded-[24px] px-5 py-5", graded.correct ? "bg-group" : "bg-group"].join(
        " ",
      )}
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
            className="ml-auto inline-flex items-center rounded-full bg-white/70 px-2 py-0.5 text-[13px] wght-620 tabular-nums text-[var(--color-apple-muted)]"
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
          <p className="text-[13px] wght-560 text-[var(--color-urgent-strong)]">왜 틀렸나요</p>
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
          <p className="text-[13px] wght-560 text-[var(--color-apple-muted)]">모범 답안</p>
          <div
            className="mt-1.5 text-[13.5px] leading-[1.6] wght-450 text-[var(--color-apple-ink)]"
            style={{ letterSpacing: "-0.012em" }}
          >
            <RichText
              text={
                graded.kind === "short-answer" && !isPaper
                  ? formatShortAnswer(graded.answer)
                  : graded.answer
              }
            />
          </div>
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
          <p className="text-[13px] wght-560 text-[var(--color-apple-muted)]">풀이</p>
          <PaperSolution
            steps={graded.steps}
            trap={isPaper || !graded.correct ? graded.trap : undefined}
          />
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
          <p className="text-[13px] wght-560 text-[var(--color-apple-muted)]">
            자료 근거{graded.evidencePage ? `, ${graded.evidencePage}쪽` : ""}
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
          className="mt-3 text-[13px] leading-[1.55] wght-450 text-[var(--color-apple-muted)]"
          style={{ letterSpacing: "-0.012em" }}
        >
          {graded.gradingNote}
        </p>
      )}
      {actions}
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
    { rating: 1, label: "다시", hint: "내일 다시" },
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
      setRatingError(clientErrorMessage(error, "복습 일정을 저장하지 못했어요."));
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
        <span className="text-[13px] text-[var(--color-apple-muted)]">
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
        <p className="text-[13px] text-[var(--color-apple-muted)]">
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
        <p className="mt-2 px-1 text-[13px] text-[var(--color-urgent-strong)]">{ratingError}</p>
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
  timeLeft,
}: {
  quiz: QuizSolveView;
  stepIndex: number;
  stepResults: Record<number, StepGradeResult>;
  flagged: Record<number, boolean>;
  examAnswers?: Record<number, string>;
  onJump: (index: number) => void;
  progress: number;
  remaining: number;
  timeLeft: string | null;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="-mx-5 bg-bg px-5 pb-3 pt-1 md:hidden">
      <div className="flex items-center justify-between gap-3">
        <p
          className="text-[17px] leading-none wght-700 tabular-nums text-fg"
          style={{ letterSpacing: "-0.02em" }}
        >
          {stepIndex + 1} / {quiz.total}
        </p>
        <p className="flex-1 text-[14px] tabular-nums text-sub">
          {examAnswers
            ? `미응답 ${remaining}문제${timeLeft ? `, ${timeLeft}` : ""}`
            : remaining === 0
              ? "모두 풀어봤어요"
              : `남은 ${remaining}문제`}
        </p>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          aria-label={expanded ? "문제 목록 접기" : "문제 목록 펴기"}
          className="-mr-1 inline-flex min-h-11 items-center gap-1 px-1 text-[14px] wght-560 text-fg"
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
        className="mt-1 h-[6px] overflow-hidden rounded-full bg-group"
      >
        <div
          className="h-full rounded-full bg-action transition-[width] duration-500 ease-out"
          style={{ width: `${progress}%` }}
        />
      </div>
      {expanded && (
        <div className={`mt-3 ${styles.jump}`}>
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
                data-state={
                  graded
                    ? graded.correct
                      ? "right"
                      : "wrong"
                    : answeredHere
                      ? "answered"
                      : undefined
                }
                data-flagged={isFlagged || undefined}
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
  continueLabel,
}: {
  quiz: QuizSolveView;
  result: SubmitOk;
  durationLabel: string;
  continueHref?: string;
  continueLabel?: string;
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
        paperFormat: question.paper?.format,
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
        unsure: graded.unsure,
        llmGraded: graded.llmGraded,
        selfAssessment: graded.selfAssessment,
      },
    ];
  });

  return (
    <QuizResultView
      title={`${quiz.title} 점수`}
      score={result.score}
      total={merged.length || result.total}
      questions={merged}
      watermark={result.watermark}
      materialId={quiz.materialId}
      courseName={quiz.courseName}
      quizId={quiz.id}
      attemptId={result.attemptId}
      durationLabel={durationLabel}
      continueHref={continueHref}
      continueLabel={continueLabel}
    />
  );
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
