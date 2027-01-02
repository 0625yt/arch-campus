"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { type CSSProperties, useState } from "react";
import { CourseStack } from "@/components/course-stack";
import { ExamFigure } from "@/components/exam-figure";
import { PaperSolution } from "@/components/exam-paper-question";
import { ExamRubricFeedback } from "@/components/exam-rubric-feedback";
import ui from "@/components/group.module.css";
import plain from "@/components/plain.module.css";
import { QuizQuestionPrompt } from "@/components/quiz-passage";
import { RichText } from "@/components/rich-text";
import { isPickQuestion, SelfAssessmentControl } from "@/components/self-assessment-control";
import { StudyTaskCompletion } from "@/components/study-task-completion";
import { WizardWatermark } from "@/components/wizard-shell";
import { formatShortAnswer } from "@/lib/answer-display";
import { archButton } from "@/lib/course-arch";
import type { ExamFigureT } from "@/lib/exam-paper/schema";
import { examPracticePoints } from "@/lib/exam-points";
import { pastExamAnswerKeys } from "@/lib/past-exam";
import type { QuizVisual } from "@/lib/quiz-passage";
import { explainRequest } from "@/lib/quiz-question-text";
import { EvidencePlace } from "./lecture-source";
import styles from "./quiz.module.css";
import { QuizSourceActions } from "./quiz-source-actions";

const BLUE = archButton("blue") as CSSProperties;

export interface ResultQuestion {
  id: number;
  kind: "multiple-choice" | "short-answer" | "essay";
  topic: string;
  stem: string;
  passage?: string | null;
  visual?: QuizVisual | null;
  /** Graph or tree an exam-paper question is answered from. */
  figure?: ExamFigureT;
  /** Set only for exam-paper questions. */
  paperFormat?: string;
  /** Exam-paper worked solution and the usual mistake. */
  steps?: string[];
  trap?: string;
  choices: { key: string; text: string; sourceLabel?: string }[] | null;
  answer: string;
  submitted: string | null;
  correct: boolean;
  explanation: string;
  evidence: string;
  evidencePage: number | null;
  gradingNote?: string;
  examPoints?: number;
  rubricFeedback?: import("@/lib/exam-feedback").RubricFeedbackT;
  /** 복수 필수답 부분 채점. */
  partial?: {
    matchedParts: string[];
    missingParts: string[];
    requiredCount: number;
  };
  /** 단답형 오답일 때 내 답이 왜 틀렸는지. */
  whyWrong?: string;
  /** 서술형을 모범답안 기준으로 의미 채점한 경우. */
  llmGraded?: boolean;
  /** Marked "헷갈리면 표시" while solving. */
  unsure?: boolean;
  selfAssessment?: import("@/lib/services/grade-quiz").GradedResult["selfAssessment"];
}

export interface ResultViewProps {
  title: string;
  score: number;
  total: number;
  questions: ResultQuestion[];
  watermark: string;
  /** 자료가 연결된 퀴즈만 표시 — null이면 자료 버튼 숨김 */
  materialId: string | null;
  /** 자료로 돌아가기 링크 만들 때 강의명 슬러그. null이면 일반 공부 페이지로. */
  courseName?: string | null;
  /** 오답만 다시 풀기 버튼 — quizId 있어야 활성화 */
  quizId: string;
  /** Persisted attempt for the post-exam reflection entry point. */
  attemptId?: string;
  /** The page has no title of its own, so the one here is its h1. */
  pageTitle?: boolean;
  durationLabel?: string;
  /** Today's wrong-answer session: go on with the rest instead of retrying these now. */
  continueHref?: string;
  continueLabel?: string;
}

/**
 * 풀이 결과 단일 진실 — solver의 채점 직후·다시보기 페이지가 공유.
 *
 * 디자인 결정: 결과 카드 자체가 "다음 액션"을 제안한다.
 *  - 오답이 있으면: "오답만 다시 풀기" CTA 강조
 *  - 모두 정답이면: "자료로 돌아가기" 또는 "새 문제 더 만들기"
 * 그래야 학습 루프가 끊기지 않는다.
 */
export function QuizResultView({
  title,
  score: initialScore,
  total,
  questions: initialQuestions,
  watermark,
  materialId,
  courseName,
  quizId,
  attemptId,
  pageTitle = false,
  durationLabel,
  continueHref,
  continueLabel = "오늘 남은 문제 이어서",
}: ResultViewProps) {
  const [questions, setQuestions] = useState(initialQuestions);
  const score = questions.length ? questions.filter((q) => q.correct).length : initialScore;
  const Title = pageTitle ? "h1" : "p";
  // Fixed when the screen opens: marking an answer as right must not make it vanish.
  const [missedIds] = useState(
    () => new Set(initialQuestions.filter((q) => !q.correct).map((q) => q.id)),
  );
  const canNarrow = missedIds.size > 0 && missedIds.size < initialQuestions.length;
  const unsureCount = initialQuestions.filter((q) => q.unsure).length;
  const [shown, setShown] = useState<"missed" | "unsure" | "all">(canNarrow ? "missed" : "all");
  const isShown = (q: ResultQuestion) =>
    shown === "all" || (shown === "missed" ? missedIds.has(q.id) : Boolean(q.unsure));
  const points = examPracticePoints(questions);
  const missedCount = questions.filter((q) => !q.correct).length;
  const unansweredCount = questions.filter((q) => !q.correct && q.submitted === null).length;
  const wrongCount = missedCount - unansweredCount;
  const weakTopics = Array.from(
    new Set(questions.filter((q) => !q.correct).map((q) => q.topic)),
  ).slice(0, 3);

  const materialHref =
    materialId && courseName
      ? `/dashboard/study/${encodeURIComponent(courseName)}/${materialId}`
      : null;
  /* In today's session a miss comes back tomorrow: an instant retry only tests memory. */
  const main = continueHref
    ? { href: continueHref, label: continueLabel }
    : missedCount > 0
      ? {
          href: `/dashboard/quiz/${quizId}/wrong`,
          label:
            unansweredCount > 0
              ? `놓친 ${missedCount}문제 다시 풀기`
              : `오답 ${wrongCount}문제만 다시 풀기`,
        }
      : materialHref
        ? { href: `${materialHref}#generate`, label: "새 문제 만들기" }
        : { href: "/dashboard/study", label: "공부 목록으로" };
  const others = [
    materialHref && { href: materialHref, label: "자료로 돌아가기" },
    { href: `/dashboard/quiz/${quizId}`, label: "처음부터 다시 풀기" },
    materialHref && { href: `${materialHref}#generate`, label: "새 문제 만들기" },
    { href: "/dashboard/review", label: "예전 오답도 같이 보기" },
    { href: "/dashboard/study", label: "공부 목록으로" },
  ].filter((link) => !!link && link.label !== main.label) as { href: string; label: string }[];
  const mainLink = (
    <Link href={main.href} className={`${ui.stone} ${styles.wide}`} style={BLUE}>
      {main.label}
    </Link>
  );

  return (
    <section className="flex flex-col gap-8 fade-up">
      {(points.maximum > 0 || points.pending > 0) && (
        <section
          className="rounded-[20px] bg-group px-5 py-4 text-[15px] leading-relaxed"
          aria-label="안내문 배점 기준 연습 결과"
        >
          <p>
            확인된 연습 배점 {points.earned}/{points.maximum}점
            {points.pending > 0 ? `, 검토 보류 ${points.pending}점` : ""}
          </p>
          <p>채점된 문항만 집계합니다. AI 연습 평가이며 교수님의 공식 시험 점수가 아닙니다.</p>
        </section>
      )}
      {attemptId && <StudyTaskCompletion materialId={materialId} weakTopics={weakTopics} />}
      <header className={styles.result}>
        <Title className="break-keep text-[17px] wght-560 text-sub">{title}</Title>
        <CourseStack
          tone="blue"
          stage={missedCount > 0 ? "due" : 4}
          className={styles.resultArch}
        />
        <p className={styles.score}>
          {score}
          <span>/{total}</span>
        </p>
        <p className="mt-2 text-[16px] text-sub">
          {missedCount === 0
            ? "다 맞혔어요"
            : [
                wrongCount > 0 && `오답 ${wrongCount}문제`,
                unansweredCount > 0 && `미응답 ${unansweredCount}문제`,
              ]
                .filter(Boolean)
                .join(", ")}
          {durationLabel ? `, ${durationLabel}` : ""}
        </p>
        {weakTopics.length > 0 && (
          <p className="mt-1 break-keep text-[16px] text-fg">
            다시 볼 주제: {weakTopics.join(", ")}
          </p>
        )}
        {mainLink}
      </header>

      {attemptId && (
        <Link
          href={`/dashboard/quiz/${quizId}/result/${attemptId}#reflection`}
          className="flex min-h-16 items-center justify-between gap-4 rounded-[20px] bg-group px-5 py-4"
        >
          <span>
            <span className="block text-[16px] wght-620 text-fg">60초 풀이 회고 남기기</span>
            <span className="mt-0.5 block break-keep text-[14px] text-sub">
              헷갈린 이유와 다음에 바꿀 한 가지를 적어요
            </span>
          </span>
          <ChevronRight aria-hidden size={18} className="shrink-0 text-sub" />
        </Link>
      )}

      <div className={styles.answers}>
        {(canNarrow || unsureCount > 0) && (
          // biome-ignore lint/a11y/useSemanticElements: a fieldset would bring its own box
          <div className={`${plain.segments} mb-0!`} role="group" aria-label="볼 문제">
            {canNarrow && (
              <button
                type="button"
                aria-pressed={shown === "missed"}
                onClick={() => setShown("missed")}
              >
                놓친 문제 {missedIds.size}
              </button>
            )}
            {unsureCount > 0 && (
              <button
                type="button"
                aria-pressed={shown === "unsure"}
                onClick={() => setShown("unsure")}
              >
                헷갈린 문제 {unsureCount}
              </button>
            )}
            <button type="button" aria-pressed={shown === "all"} onClick={() => setShown("all")}>
              전체 {initialQuestions.length}
            </button>
          </div>
        )}
        {questions.map((q, idx) => (
          <div key={q.id} hidden={!isShown(q)}>
            <ResultCard q={q} idx={idx + 1} />
            {materialId && (
              <QuizSourceActions
                quizId={quizId}
                questionId={q.id}
                page={q.evidencePage}
                question={explainRequest(q)}
              />
            )}
            {attemptId && q.submitted && (
              <SelfAssessmentControl
                refreshOnChange={!continueHref}
                quizId={quizId}
                attemptId={attemptId}
                questionId={q.id}
                correct={q.correct}
                selfAssessed={q.selfAssessment?.accepted}
                isPick={isPickQuestion(q.kind, q.paperFormat)}
                onChange={(result) =>
                  setQuestions((prev) =>
                    prev.map((item) => (item.id === q.id ? { ...item, ...result } : item)),
                  )
                }
              />
            )}
          </div>
        ))}
      </div>

      <WizardWatermark modelText={watermark} />

      <nav aria-label="다음에 할 일" className={styles.links}>
        {others.map((link) => (
          <Link key={link.label} href={link.href} className={ui.quiet}>
            {link.label}
          </Link>
        ))}
      </nav>
    </section>
  );
}

function ResultCard({ q, idx }: { q: ResultQuestion; idx: number }) {
  return (
    <article>
      <div className="flex items-center justify-between">
        <p className="text-[15px] text-sub">
          {idx}번, {q.topic}
          {q.unsure && ", 헷갈림"}
        </p>
        <span
          className={`text-[15px] wght-620 ${
            q.correct ? "text-[var(--color-apple-success)]" : "text-[var(--color-urgent-strong)]"
          }`}
        >
          {q.correct ? "정답" : q.submitted === null ? "미응답" : "오답"}
        </span>
      </div>
      {q.llmGraded && (
        <p className="mt-2 text-[14px] text-sub">
          서술 기준과 자료 근거를 바탕으로 의미를 비교한 결과예요.
        </p>
      )}
      <QuizQuestionPrompt
        stem={q.stem}
        passage={q.passage}
        visual={q.visual}
        className="mt-2 break-keep text-[19px] leading-[1.5] wght-600 text-fg wrap-anywhere"
      />
      {q.figure && <ExamFigure figure={q.figure} />}
      {q.kind === "multiple-choice" && q.choices ? (
        <div className="mt-4 flex flex-col gap-2">
          {q.choices.map((c) => {
            const isAnswer = pastExamAnswerKeys(q.answer).includes(c.key);
            const isSubmitted = pastExamAnswerKeys(q.submitted).includes(c.key);
            const wrongPick = isSubmitted && !q.correct;
            return (
              <div
                key={c.key}
                className={styles.choice}
                data-done
                data-size="small"
                data-state={isAnswer ? "right" : wrongPick ? "wrong" : undefined}
              >
                <b>{choiceLabel(q.choices ?? [], c.key)}</b>
                <RichText text={c.text} className="flex-1" />
                {isAnswer && <span className="text-[14px] wght-620">정답</span>}
                {wrongPick && <span className="text-[14px] wght-620">내 답</span>}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <AnswerBox
            label="내가 적은 답"
            value={q.submitted ?? "미응답"}
            tone={q.correct ? "good" : "neutral"}
          />
          <AnswerBox
            label={q.kind === "essay" ? "비교 기준" : "정답 표현"}
            value={
              q.kind === "short-answer" && !q.paperFormat ? formatShortAnswer(q.answer) : q.answer
            }
            rich
            tone="neutral"
          />
        </div>
      )}

      <ExamRubricFeedback feedback={q.rubricFeedback} />
      {/* 복수 필수답 부분 채점 — 맞은 답·빠진 답 칩. */}
      {q.partial && (q.partial.matchedParts.length > 0 || q.partial.missingParts.length > 0) && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[14px] wght-560 tabular-nums text-[var(--color-apple-muted)]">
            {q.partial.matchedParts.length}/{q.partial.requiredCount} 맞음
          </span>
          {q.partial.matchedParts.map((p) => (
            <span
              key={`m-${p}`}
              className="inline-flex items-center gap-1 rounded-[9px] bg-[color:rgba(52,199,89,0.12)] px-2 py-1 text-[14px] wght-560 text-[var(--color-apple-success)]"
            >
              <span aria-hidden>✓</span>
              {p}
            </span>
          ))}
          {q.partial.missingParts.map((p) => (
            <span
              key={`x-${p}`}
              className="inline-flex items-center gap-1 rounded-[9px] bg-[var(--color-urgent-soft)] px-2 py-1 text-[14px] wght-560 text-[var(--color-urgent-strong)]"
            >
              <span aria-hidden>✕</span>
              {p}
            </span>
          ))}
        </div>
      )}

      {/* 오답 이유 — 내 답이 왜 틀렸는지. */}
      {!q.correct && q.whyWrong && (
        <div className="mt-3 rounded-[20px] bg-[var(--color-urgent-soft)] px-5 py-4">
          <p className="text-[15px] wght-620 text-[var(--color-urgent-strong)]">왜 틀렸나요</p>
          <p className="mt-1 text-[15px] leading-[1.6] text-[var(--color-apple-ink)]">
            {q.whyWrong}
          </p>
        </div>
      )}

      <div className="mt-5 px-1">
        <p className="text-[15px] wght-620 text-fg">풀이</p>
        <PaperSolution steps={q.steps} trap={q.paperFormat || !q.correct ? q.trap : undefined} />
        <div className="mt-1.5 text-[15px] leading-[1.65] text-[var(--color-apple-ink)]">
          <RichText text={q.explanation} />
        </div>
        {q.gradingNote && (
          <p className="mt-3 text-[14px] leading-[1.55] text-[var(--color-apple-muted)]">
            {q.gradingNote}
          </p>
        )}
        {q.evidence && (
          <p className="mt-3 text-[14px] leading-[1.5] text-[var(--color-apple-muted)]">
            근거: “{q.evidence}”
            <EvidencePlace page={q.evidencePage} />
          </p>
        )}
      </div>
    </article>
  );
}

function AnswerBox({
  label,
  value,
  tone,
  rich = false,
}: {
  label: string;
  value: string;
  tone: "good" | "neutral";
  /** Answer keys may hold formulas or code; what the student typed stays as typed. */
  rich?: boolean;
}) {
  return (
    <div
      className={`rounded-[20px] px-5 py-4 ${
        tone === "good" ? "bg-[color:rgba(52,199,89,0.12)]" : "bg-group"
      }`}
    >
      <p className="text-[14px] text-sub">{label}</p>
      <div className="mt-1 text-[16px] leading-[1.6] text-[var(--color-apple-ink)] whitespace-pre-line">
        {rich ? <RichText text={value} /> : value}
      </div>
    </div>
  );
}

/** A–D by position on screen. Retry sessions shuffle the order while keys stay the answers. */
export function choiceLabel(choices: Array<{ key: string }>, key: string): string {
  const index = choices.findIndex((choice) => choice.key === key);
  return index >= 0 && index < 4 ? "ABCD"[index] : key;
}
