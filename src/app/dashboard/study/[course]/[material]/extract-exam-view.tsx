"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { WizardWatermark } from "@/components/wizard-shell";
import type { ExtractedExamView } from "@/lib/data/quizzes";
import { canShufflePastChoices, shufflePastExam } from "@/lib/past-exam";
import type { PastExamProgress } from "@/lib/past-exam-progress";
import type { ExamExtractedQuestionT } from "@/lib/schemas";
import type { GradedResult } from "@/lib/services/grade-quiz";
import { ExamQuestionRow } from "./exam-question-row";

/**
 * type=exam 자료의 추출 결과 표시.
 *
 * 각 문제는 ExamQuestionRow (게이트 컴포넌트) — 정답 노출은 사용자가 답 입력 후.
 * 자료 분량이 100문제 넘으면 truncated 표시.
 */
export function ExtractExamView({
  extracted,
  className,
  recordProgress = true,
  initialFilter = "all",
}: {
  extracted: ExtractedExamView;
  className?: string;
  recordProgress?: boolean;
  initialFilter?: "all" | "wrong";
}) {
  // 본문에 답이 없어 AI가 추정으로 채운 문제 수 — 있으면 상단에 한 줄 안내(§4 투명성).
  const [questionOrder, setQuestionOrder] = useState(true);
  const [choiceOrder, setChoiceOrder] = useState(true);
  const [questions, setQuestions] = useState(extracted.questions);
  const [round, setRound] = useState(0);
  const [progress, setProgress] = useState<
    (PastExamProgress & { historyTruncated?: boolean }) | null
  >(null);
  const [progressError, setProgressError] = useState("");
  const [filter, setFilter] = useState("all");
  const attempt = useRef<string | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const refreshProgress = useCallback(async () => {
    const r = await fetch(`/api/quiz/${extracted.quizId}/past-attempts`, { cache: "no-store" });
    if (!r.ok) throw new Error("progress");
    const body = await r.json();
    setProgress(body);
    return body as PastExamProgress;
  }, [extracted.quizId]);
  useEffect(() => {
    if (!recordProgress) return;
    refreshProgress()
      .then((p) => {
        if (initialFilter === "wrong") {
          setQuestions(
            shufflePastExam(
              extracted.questions.filter((q) => p.unresolved.includes(q.id)),
              { questions: true, choices: true },
            ),
          );
          setFilter("wrong");
        }
      })
      .catch(() => setProgressError("오답 기록을 불러오지 못했어요. 다시 불러오기를 눌러주세요."));
  }, [refreshProgress, recordProgress, initialFilter, extracted.questions]);
  function startRound(mode: string) {
    attempt.current = null;
    setFilter(mode);
    const ids =
      mode === "wrong" ? progress?.unresolved : mode === "frequent" ? progress?.frequent : null;
    setQuestions(
      shufflePastExam(
        ids ? extracted.questions.filter((q) => ids.includes(q.id)) : extracted.questions,
        { questions: questionOrder, choices: choiceOrder },
      ),
    );
    setRound((n) => n + 1);
  }
  function grade(q: ExamExtractedQuestionT, response: string, selfAssessment?: boolean) {
    const work = queue.current
      .catch(() => {})
      .then(async () => {
        attempt.current ??= crypto.randomUUID();
        const r = await fetch(`/api/quiz/${extracted.quizId}/past-attempts`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            attemptId: attempt.current,
            questionId: q.id,
            response,
            selfAssessment,
          }),
        });
        const result = await r.json();
        if (!r.ok || !result.ok) throw new Error("grade");
        if (!result.pending)
          await refreshProgress().catch(() =>
            setProgressError("판정은 저장했지만 통계를 새로 불러오지 못했어요."),
          );
        return result as { pending?: boolean; result: GradedResult; reason?: string };
      });
    queue.current = work;
    return work;
  }

  useEffect(() => {
    setQuestions(shufflePastExam(extracted.questions, { questions: true, choices: true }));
    setRound(1);
  }, [extracted.questions]);
  const locked = extracted.questions.filter((q) => q.choices && !canShufflePastChoices(q)).length;
  const counts = {
    choice: questions.filter((q) => q.kind === "multiple-choice").length,
    short: questions.filter((q) => q.kind === "short-answer").length,
    essay: questions.filter((q) => q.kind === "essay").length,
  };
  const aiGuessCount = extracted.questions.filter((q) => q.answerSource === "ai").length;

  return (
    <section className={className}>
      <header className="mb-5 flex items-baseline justify-between gap-3">
        <h2
          className="text-[18px] wght-620 text-[var(--color-apple-ink)] sm:text-[20px]"
          style={{ letterSpacing: "-0.012em" }}
        >
          기출문제 {extracted.questions.length}개
        </h2>
        <p
          className="text-[12px] wght-450 text-[var(--color-apple-muted)]"
          style={{ letterSpacing: "-0.012em" }}
        >
          본인 답을 적은 후 정답을 봐주세요
        </p>
      </header>

      <p className="mb-4 text-sm leading-relaxed text-[var(--color-apple-muted)]">
        {extracted.coverage?.totalQuestions === extracted.questions.length &&
        !extracted.coverage?.truncated
          ? `원문 ${extracted.questions.length}문항 전체를 가져왔어요.`
          : "자료에 실린 문제를 그대로 가져왔어요. 원문과 문항 수를 확인해주세요."}
        {` 객관식 ${counts.choice} · 단답형 ${counts.short} · 서술형 ${counts.essay}`}
      </p>
      {extracted.coverage?.truncated && (
        <p role="status" className="mb-4 rounded-lg bg-amber-50 p-4 text-sm leading-relaxed">
          {extracted.coverage.totalQuestions
            ? `전체 ${extracted.coverage.totalQuestions}문항 중 처음 ${extracted.questions.length}문항을 가져왔어요.`
            : `입력 크기 한도로 자료의 앞부분에서 ${extracted.questions.length}문항을 가져왔어요.`}{" "}
          남은 범위는 파일을 나눠 올려주세요. 원본 파일은 그대로 보관되어 있어요.
        </p>
      )}
      {recordProgress && (
        <section
          aria-label="기출 오답 분석"
          className="mb-5 rounded-xl border p-4 text-sm leading-relaxed"
        >
          <h3 className="font-semibold">자주 틀리는 유형과 문제</h3>
          {progress?.historyTruncated && (
            <p className="mt-2">최근 5,000개 풀이 기록을 기준으로 집계했어요.</p>
          )}
          <div className="my-3 flex flex-wrap gap-3">
            <button
              type="button"
              className="min-h-11 rounded-full border px-4"
              onClick={() => startRound("all")}
            >
              전체 문제
            </button>
            <button
              type="button"
              className="min-h-11 rounded-full border px-4"
              onClick={() => startRound("wrong")}
            >
              오답만 풀기 ({progress?.unresolved.length ?? 0})
            </button>
            <button
              type="button"
              className="min-h-11 rounded-full border px-4"
              onClick={() => startRound("frequent")}
            >
              2회 이상 틀린 문제 ({progress?.frequent.length ?? 0})
            </button>
          </div>
          <p>
            {filter === "all"
              ? "전체"
              : filter === "wrong"
                ? "최근 판정이 오답인"
                : "2회 이상 틀렸던"}{" "}
            {questions.length}문항을 풀고 있어요. 보류한 답안과 정답만 본 문항은 오답에 포함하지
            않아요.
          </p>
          {progressError && (
            <p role="alert">
              {progressError}
              <button
                type="button"
                className="ml-3 min-h-11 underline"
                onClick={() =>
                  refreshProgress()
                    .then(() => setProgressError(""))
                    .catch(() => {})
                }
              >
                다시 불러오기
              </button>
            </p>
          )}
          {progress?.types.length ? (
            <>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left">
                  <caption className="mb-2 text-left">유형별 누적 오답</caption>
                  <thead>
                    <tr>
                      <th className="p-2">유형</th>
                      <th className="p-2">틀린 횟수 / 풀이</th>
                      <th className="p-2">오답률</th>
                    </tr>
                  </thead>
                  <tbody>
                    {progress.types.map((t) => (
                      <tr key={t.category}>
                        <td className="p-2">{t.category}</td>
                        <td className="p-2">
                          {t.wrong} / {t.attempts}
                        </td>
                        <td className="p-2">{Math.round((t.wrong / t.attempts) * 100)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <details className="mt-3">
                <summary className="min-h-11 cursor-pointer py-2">문항별 틀린 횟수 보기</summary>
                <ul>
                  {progress.items
                    .filter((i) => i.wrong > 0)
                    .map((item) => {
                      const q = extracted.questions.find((q) => q.id === item.questionId);
                      return (
                        <li key={item.questionId} className="border-t py-3">
                          <button
                            type="button"
                            className="text-left underline"
                            onClick={() => {
                              attempt.current = null;
                              setQuestions(q ? [q] : []);
                              setFilter("question");
                              setRound((n) => n + 1);
                            }}
                          >
                            {q?.sourceNumber ? `원문 ${q.sourceNumber}번` : `${item.questionId}번`}{" "}
                            · {item.category} · {item.wrong}회 오답 / {item.attempts}회 풀이 ·{" "}
                            {item.latestCorrect ? "최근 정답" : "다시 풀기"}
                          </button>
                          <p className="mt-1">{q?.stem}</p>
                        </li>
                      );
                    })}
                </ul>
              </details>
            </>
          ) : (
            <p className="mt-3">
              아직 저장된 풀이가 없어요. 답을 확인하면 유형별·문항별 기록이 쌓여요.
            </p>
          )}
        </section>
      )}
      <fieldset className="mb-5 rounded-xl border border-[var(--color-apple-hairline)] p-4 text-sm">
        <legend className="px-2 font-medium">풀이 순서</legend>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <label className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={questionOrder}
              onChange={(e) => setQuestionOrder(e.target.checked)}
            />
            문제 순서 섞기
          </label>
          <label className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={choiceOrder}
              onChange={(e) => setChoiceOrder(e.target.checked)}
            />
            객관식 보기 섞기
          </label>
          <button
            type="button"
            className="min-h-11 rounded-full border px-4"
            onClick={() => {
              startRound(filter);
            }}
          >
            다시 섞어 풀기 · 답안 초기화
          </button>
        </div>
        <p className="mt-2 leading-relaxed text-[var(--color-apple-muted)]">
          문제와 보기의 내용, 정답은 원문을 유지해요. 복수 정답은 해당 보기를 모두 선택하세요.
          서술형은 작성한 답과 원문 답안을 비교하며 확인할 수 있어요.
        </p>
        {locked > 0 && (
          <p className="mt-2 text-[var(--color-apple-muted)]">
            보기 번호·위치를 참조하는 {locked}문항은 보기 순서를 유지해요.
          </p>
        )}
      </fieldset>
      {aiGuessCount > 0 && (
        <p
          className="mb-4 rounded-[10px] bg-[var(--color-apple-action-soft)] px-3.5 py-2.5 text-[12.5px] leading-[1.55] wght-450 text-[var(--color-apple-action)]"
          style={{ letterSpacing: "-0.012em" }}
        >
          이 중 <strong className="wght-700">{aiGuessCount}개</strong>는 자료 본문에 답이 없어 AI가
          추정한 정답이에요. <strong className="wght-700">AI 추정</strong> 표시가 붙은 문제는 틀릴
          수 있으니 꼭 본인이 확인하세요.
        </p>
      )}

      {questions.length === 0 && (
        <p role="status" className="mb-5 rounded-xl border p-5">
          {filter === "wrong"
            ? "현재 남아 있는 오답이 없어요. 전체 문제에서 계속 연습할 수 있어요."
            : "이 조건에 해당하는 문제가 아직 없어요. 전체 문제에서 시작해 주세요."}
        </p>
      )}
      <ul className="flex flex-col gap-3 sm:gap-4">
        {questions.map((q, index) => (
          <li key={`${round}-${q.id}`}>
            <ExamQuestionRow
              q={q}
              displayNumber={index + 1}
              onGrade={recordProgress ? grade : undefined}
              onRetry={() => {
                attempt.current = null;
              }}
            />
          </li>
        ))}
      </ul>

      <div className="mt-6 px-2">
        <WizardWatermark modelText={extracted.watermark} />
      </div>
    </section>
  );
}
