"use client";

import Link from "next/link";
import { useState } from "react";
import { ExamFigure } from "@/components/exam-figure";
import { PaperSolution } from "@/components/exam-paper-question";
import { ExamRubricFeedback } from "@/components/exam-rubric-feedback";
import { QuizQuestionPrompt } from "@/components/quiz-passage";
import { RichText } from "@/components/rich-text";
import { SelfAssessmentControl } from "@/components/self-assessment-control";
import { StudyTaskCompletion } from "@/components/study-task-completion";
import { WizardWatermark } from "@/components/wizard-shell";
import { examPracticePoints } from "@/lib/exam-feedback";
import type { ExamFigureT } from "@/lib/exam-paper/schema";
import { pastExamAnswerKeys } from "@/lib/past-exam";
import type { QuizVisual } from "@/lib/quiz-passage";

export interface ResultQuestion {
  id: number;
  kind: "multiple-choice" | "short-answer" | "essay";
  topic: string;
  stem: string;
  passage?: string | null;
  visual?: QuizVisual | null;
  /** Graph or tree an exam-paper question is answered from. */
  figure?: ExamFigureT;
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
  /** 화면에 들어왔을 때 스크롤 헤더 */
  showHero?: boolean;
  durationLabel?: string;
  /** Today's wrong-answer session: go on with the rest instead of retrying these now. */
  continueHref?: string;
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
  showHero = true,
  durationLabel,
  continueHref,
}: ResultViewProps) {
  const [questions, setQuestions] = useState(initialQuestions);
  const score = questions.length ? questions.filter((q) => q.correct).length : initialScore;
  const points = examPracticePoints(questions);
  const missedCount = questions.filter((q) => !q.correct).length;
  const unansweredCount = questions.filter((q) => !q.correct && q.submitted === null).length;
  const wrongCount = missedCount - unansweredCount;
  const ratio = total > 0 ? Math.round((score / total) * 100) : 0;
  const weakTopics = Array.from(
    new Set(questions.filter((q) => !q.correct).map((q) => q.topic)),
  ).slice(0, 3);

  return (
    <section className="flex flex-col gap-6 fade-up">
      {(points.maximum > 0 || points.pending > 0) && (
        <section
          className="rounded-xl border border-[var(--color-line-strong)] p-4 text-sm"
          aria-label="안내문 배점 기준 연습 결과"
        >
          <p>
            확인된 연습 배점 {points.earned}/{points.maximum}점
            {points.pending > 0 ? ` · 검토 보류 ${points.pending}점` : ""}
          </p>
          <p>채점된 문항만 집계합니다. AI 연습 평가이며 교수님의 공식 시험 점수가 아닙니다.</p>
        </section>
      )}
      {attemptId && <StudyTaskCompletion materialId={materialId} weakTopics={weakTopics} />}
      {showHero && (
        <header className="rounded-[24px] border border-[var(--color-apple-hairline)] bg-white/96 p-6 shadow-[0_24px_80px_rgba(15,23,42,0.06)] backdrop-blur-xl sm:p-8">
          <p className="text-[12px] wght-560 text-[var(--color-apple-muted)]">{title}</p>
          <div className="mt-4 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p
                className="text-[54px] wght-620 tabular-nums leading-none text-[var(--color-apple-ink)] sm:text-[64px]"
                style={{ letterSpacing: "-0.024em" }}
              >
                {score}
                <span className="text-[var(--color-apple-muted)]">/{total}</span>
              </p>
              <p className="mt-3 text-[14px] wght-450 text-[var(--color-apple-muted)]">
                정답률 {ratio}% · 오답 {wrongCount}문제
                {unansweredCount > 0 ? ` · 미응답 ${unansweredCount}문제` : ""}
                {durationLabel ? ` · ${durationLabel}` : ""}
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-3 lg:min-w-[360px]">
              <InsightCard
                label="지금 상태"
                value={missedCount === 0 ? "안정" : missedCount <= 2 ? "복습 필요" : "다시 점검"}
                tone={missedCount === 0 ? "good" : missedCount <= 2 ? "neutral" : "bad"}
              />
              <InsightCard
                label="헷갈린 주제"
                value={weakTopics[0] ?? "없음"}
                tone={weakTopics.length > 0 ? "neutral" : "good"}
              />
              <InsightCard
                label="다음 행동"
                value={
                  unansweredCount > 0
                    ? "놓친 문제 다시"
                    : wrongCount > 0
                      ? "오답만 다시"
                      : "새 문제 더"
                }
                tone={missedCount > 0 ? "bad" : "good"}
              />
            </div>
          </div>

          {weakTopics.length > 0 && (
            <div className="mt-5 flex flex-wrap gap-2">
              {weakTopics.map((topic) => (
                <span
                  key={topic}
                  className="inline-flex rounded-full bg-[color:rgba(255,159,10,0.14)] px-3 py-1.5 text-[12px] wght-560 text-[color:rgb(180,83,9)]"
                >
                  취약: {topic}
                </span>
              ))}
            </div>
          )}
        </header>
      )}

      {attemptId && (
        <Link
          href={`/dashboard/quiz/${quizId}/result/${attemptId}#reflection`}
          className="flex items-center justify-between gap-4 rounded-[20px] border border-[var(--color-apple-hairline)] bg-[var(--color-apple-pearl)] p-5 transition hover:border-[var(--color-apple-action)]"
        >
          <div>
            <p className="text-[14px] wght-620 text-[var(--color-apple-ink)]">
              60초 풀이 회고 남기기
            </p>
            <p className="mt-1 text-[12px] text-[var(--color-apple-muted)]">
              헷갈린 이유와 다음 복습에서 바꿀 한 가지를 기록해요.
            </p>
          </div>
          <span aria-hidden className="text-[var(--color-apple-action)]">
            ↗
          </span>
        </Link>
      )}

      <div className="flex flex-col gap-5">
        {questions.map((q, idx) => (
          <div key={q.id}>
            <ResultCard q={q} idx={idx + 1} />
            {attemptId && q.submitted && (
              <SelfAssessmentControl
                refreshOnChange={!continueHref}
                quizId={quizId}
                attemptId={attemptId}
                questionId={q.id}
                correct={q.correct}
                selfAssessed={q.selfAssessment?.accepted}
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

      {/* 글로벌 복습 큐 진입점 — 이 퀴즈가 아닌 "전체 누적 오답"으로 가는 다리.
          본문 끝·sticky 액션 위 1줄 secondary 링크라 산만하지 않으면서 진입 가능. */}
      <div className="flex items-center justify-center pt-2">
        <Link
          href="/dashboard/review"
          className="text-[12.5px] wght-450 text-[var(--color-apple-muted)] hover:text-[var(--color-apple-action)]"
          style={{ letterSpacing: "-0.012em" }}
        >
          예전 오답도 같이 보기 ›
        </Link>
      </div>

      <WizardWatermark modelText={watermark} />

      {/* 모바일: sticky 풀고 일반 흐름. sticky로 두면 5개 버튼이 세로 누적해 화면 절반 점유 + mobile-nav(h-14)에 가려짐.
          sm↑: sticky 유지, mobile-nav 없음. */}
      <div
        className="mt-6 flex flex-col gap-2 sm:sticky sm:bottom-4 sm:flex-row"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px))" }}
      >
        {continueHref && (
          <Link
            href={continueHref}
            className="inline-flex h-[44px] shrink-0 items-center sm:flex-1 justify-center rounded-full bg-[var(--color-apple-action)] px-6 text-[14px] wght-560 text-on-accent transition-all hover:bg-[var(--color-apple-action-hover)]"
          >
            오늘 남은 문제 이어서
          </Link>
        )}
        {/* In today's session a miss comes back tomorrow: an instant retry only tests memory. */}
        {missedCount > 0 && !continueHref && (
          <Link
            href={`/dashboard/quiz/${quizId}/wrong`}
            className="inline-flex h-[44px] shrink-0 items-center sm:flex-1 justify-center rounded-full bg-[var(--color-urgent)] px-6 text-[14px] wght-560 text-white transition-all hover:opacity-90"
          >
            {unansweredCount > 0
              ? `놓친 ${missedCount}문제 다시 풀기`
              : `오답 ${wrongCount}문제만 다시 풀기`}
          </Link>
        )}
        {materialId && courseName && (
          <Link
            href={`/dashboard/study/${encodeURIComponent(courseName)}/${materialId}`}
            className="inline-flex h-[44px] shrink-0 items-center sm:flex-1 justify-center rounded-full bg-[var(--color-apple-action)] px-6 text-[14px] wght-560 text-on-accent transition-all hover:bg-[var(--color-apple-action-hover)]"
          >
            자료로 돌아가기
          </Link>
        )}
        <Link
          href={`/dashboard/quiz/${quizId}`}
          className="inline-flex h-[44px] shrink-0 items-center sm:flex-1 justify-center rounded-full bg-white px-6 text-[14px] wght-560 text-[var(--color-apple-ink)] transition-all hover:bg-[var(--color-apple-pearl)]"
        >
          처음부터 다시 풀기
        </Link>
        {/* 재생성 — 같은 자료 페이지의 generate-form으로 직진. 자료 없는 quiz(예: 시연 mock)는 숨김.
            새 문제는 다른 난이도·새 시드라 사용자가 같은 자료 한 번 더 깊이 점검 가능. */}
        {materialId && courseName && (
          <Link
            href={`/dashboard/study/${encodeURIComponent(courseName)}/${materialId}#generate`}
            className="inline-flex h-[44px] shrink-0 items-center sm:flex-1 justify-center rounded-full bg-white px-6 text-[14px] wght-560 text-[var(--color-apple-ink)] transition-all hover:bg-[var(--color-apple-pearl)]"
          >
            새 문제 만들기
          </Link>
        )}
        <Link
          href="/dashboard/study"
          className="inline-flex h-[44px] shrink-0 items-center sm:flex-1 justify-center rounded-full bg-white px-6 text-[14px] wght-560 text-[var(--color-apple-muted)] transition-all hover:bg-[var(--color-apple-pearl)] hover:text-[var(--color-apple-ink)]"
        >
          공부 목록으로
        </Link>
      </div>
    </section>
  );
}

function ResultCard({ q, idx }: { q: ResultQuestion; idx: number }) {
  return (
    <article
      className={`rounded-[24px] border border-[var(--color-apple-hairline)] bg-white/96 p-6 shadow-[0_20px_60px_rgba(15,23,42,0.05)] ${
        q.correct ? "" : "ring-1 ring-[var(--color-urgent-soft)]"
      }`}
    >
      <div className="flex items-center justify-between">
        <p className="text-[12px] wght-560 text-[var(--color-apple-muted)]">
          {idx} · {q.topic}
        </p>
        <span
          className={`text-[12px] wght-620 ${
            q.correct ? "text-[var(--color-apple-success)]" : "text-[var(--color-urgent-strong)]"
          }`}
        >
          {q.correct ? "정답" : q.submitted === null ? "미응답" : "오답"}
        </span>
      </div>
      {q.llmGraded && (
        <p className="mt-2 text-[11.5px] wght-450 text-[var(--color-apple-muted)]">
          서술 기준과 자료 근거를 바탕으로 의미를 비교한 결과예요.
        </p>
      )}
      <QuizQuestionPrompt
        stem={q.stem}
        passage={q.passage}
        visual={q.visual}
        className="mt-3 text-[15px] leading-[1.55] wght-560 text-[var(--color-apple-ink)] wrap-anywhere"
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
                className={`flex items-start gap-3 rounded-[16px] px-4 py-3 text-[14px] leading-[1.5] ${
                  isAnswer
                    ? "bg-[color:rgba(52,199,89,0.12)] text-[var(--color-apple-ink)]"
                    : wrongPick
                      ? "bg-[var(--color-urgent-soft)] text-[var(--color-urgent-strong)]"
                      : "bg-[var(--color-apple-pearl)] text-[var(--color-apple-muted)]"
                }`}
              >
                <span className="wght-620">{choiceLabel(q.choices ?? [], c.key)}.</span>
                <RichText text={c.text} className="flex-1" />
                {isAnswer && (
                  <span className="text-[11px] wght-560 text-[var(--color-apple-success)]">
                    정답
                  </span>
                )}
                {wrongPick && (
                  <span className="text-[11px] wght-560 text-[var(--color-urgent-strong)]">
                    내 답
                  </span>
                )}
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
            value={q.answer}
            tone="neutral"
          />
        </div>
      )}

      <ExamRubricFeedback feedback={q.rubricFeedback} />
      {/* 복수 필수답 부분 채점 — 맞은 답·빠진 답 칩. */}
      {q.partial && (q.partial.matchedParts.length > 0 || q.partial.missingParts.length > 0) && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] wght-560 tabular-nums text-[var(--color-apple-muted)]">
            {q.partial.matchedParts.length}/{q.partial.requiredCount} 맞음
          </span>
          {q.partial.matchedParts.map((p) => (
            <span
              key={`m-${p}`}
              className="inline-flex items-center gap-1 rounded-[9px] bg-[color:rgba(52,199,89,0.12)] px-2 py-1 text-[12.5px] wght-560 text-[var(--color-apple-success)]"
            >
              <span aria-hidden>✓</span>
              {p}
            </span>
          ))}
          {q.partial.missingParts.map((p) => (
            <span
              key={`x-${p}`}
              className="inline-flex items-center gap-1 rounded-[9px] bg-[var(--color-urgent-soft)] px-2 py-1 text-[12.5px] wght-560 text-[var(--color-urgent-strong)]"
            >
              <span aria-hidden>✕</span>
              {p}
            </span>
          ))}
        </div>
      )}

      {/* 오답 이유 — 내 답이 왜 틀렸는지. */}
      {!q.correct && q.whyWrong && (
        <div className="mt-3 rounded-[14px] bg-[var(--color-urgent-soft)] px-3.5 py-3">
          <p className="text-[11px] wght-560 text-[var(--color-urgent-strong)]">왜 틀렸나요</p>
          <p className="mt-1.5 text-[13px] leading-[1.55] text-[var(--color-apple-ink)]">
            {q.whyWrong}
          </p>
        </div>
      )}

      <div className="mt-4 rounded-[18px] bg-[var(--color-apple-pearl)] p-4">
        <p className="text-[12px] wght-560 text-[var(--color-apple-muted)]">풀이</p>
        <PaperSolution steps={q.steps} trap={q.trap} />
        <div className="mt-2 text-[13px] leading-[1.6] text-[var(--color-apple-ink)]">
          <RichText text={q.explanation} />
        </div>
        {q.gradingNote && (
          <p className="mt-3 rounded-[14px] bg-white/80 px-3.5 py-3 text-[12.5px] leading-[1.55] text-[var(--color-apple-muted)]">
            {q.gradingNote}
          </p>
        )}
        {q.evidence && (
          <p className="mt-3 border-t border-[var(--color-apple-hairline)] pt-3 text-[12px] wght-450 italic leading-[1.5] text-[var(--color-apple-muted)]">
            자료 인용: &quot;{q.evidence}&quot;
            {q.evidencePage ? ` · ${q.evidencePage}쪽` : ""}
          </p>
        )}
      </div>
    </article>
  );
}

function InsightCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "good" | "neutral" | "bad";
}) {
  const toneClass =
    tone === "good"
      ? "bg-[color:rgba(52,199,89,0.10)] text-[var(--color-apple-success)]"
      : tone === "bad"
        ? "bg-[var(--color-urgent-soft)] text-[var(--color-urgent-strong)]"
        : "bg-[var(--color-apple-pearl)] text-[var(--color-apple-ink)]";

  return (
    <div className={`rounded-[18px] px-4 py-3 ${toneClass}`}>
      <p className="text-[11px] wght-560 opacity-75">{label}</p>
      <p className="mt-2 text-[13px] leading-[1.45] wght-620">{value}</p>
    </div>
  );
}

function AnswerBox({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "good" | "neutral";
}) {
  return (
    <div
      className={`rounded-[16px] px-4 py-3 ${
        tone === "good" ? "bg-[color:rgba(52,199,89,0.10)]" : "bg-[color:rgba(59,130,246,0.06)]"
      }`}
    >
      <p className="text-[11px] wght-560 text-[var(--color-apple-muted)]">{label}</p>
      <p className="mt-2 text-[13.5px] leading-[1.6] text-[var(--color-apple-ink)] whitespace-pre-line">
        {value}
      </p>
    </div>
  );
}

/** A–D by position on screen. Retry sessions shuffle the order while keys stay the answers. */
export function choiceLabel(choices: Array<{ key: string }>, key: string): string {
  const index = choices.findIndex((choice) => choice.key === key);
  return index >= 0 && index < 4 ? "ABCD"[index] : key;
}
