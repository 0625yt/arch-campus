"use client";

import { useState } from "react";
import { canShufflePastChoices, pastExamAnswerKeys, pastExamCorrect } from "@/lib/past-exam";
import type { ExamExtractedQuestionT } from "@/lib/schemas";
import type { GradedResult } from "@/lib/services/grade-quiz";

/**
 * 기출 추출 결과의 한 문제 행 — 치팅 라인 §4 정답 노출 게이트.
 *
 * 사활:
 *   - 자료 PDF에 답이 있다고 해서 자동으로 보여주면 "PDF 한 장 올리고 정답 받는 앱" = Gauth.
 *   - 학생이 "내 답 입력" 또는 "정답 보기" 의사를 명시해야 정답·해설 노출.
 *   - "정답 보기"는 마지막 수단 — 우선은 자기 답을 적게 유도.
 *
 * 상태:
 *   - revealed=false  (기본): stem·choices만 노출, answer·explanation 가림
 *   - 사용자 답 입력 후 "확인" 클릭 → revealed=true → 정답·해설 노출
 *   - "그냥 정답 보기" (탈출구) 클릭 → revealed=true (단, 자기 답 입력 안 한 행은 시각적 구분)
 *
 * needsManualCheck=true면 시각적으로 ⚠ 표시: "AI가 자신 없음, 본인이 확인 필요".
 *
 * answerSource (CLAUDE.md §4):
 *   - "material": 본문에 정답이 적혀있던 문제 — 신뢰도 높음.
 *   - "ai": 본문에 정답이 없어 exam-solve가 추론한 추정 정답 — "AI 추정, 틀릴 수 있음" 경고 필수.
 *     채점은 동일하게 동작하되 "AI 추정 기준"임을 명시한다.
 */
export function ExamQuestionRow({
  q,
  displayNumber,
  onGrade,
  onRetry,
}: {
  q: ExamExtractedQuestionT;
  displayNumber?: number;
  onGrade?: (
    q: ExamExtractedQuestionT,
    response: string,
    selfAssessment?: boolean,
  ) => Promise<{ pending?: boolean; result: GradedResult; reason?: string }>;
  onRetry?: () => void;
}) {
  const [myAnswer, setMyAnswer] = useState<string>("");
  const [revealed, setRevealed] = useState(false);
  const [revealedWithoutAnswer, setRevealedWithoutAnswer] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [judgement, setJudgement] = useState<{
    pending?: boolean;
    result: GradedResult;
    reason?: string;
  } | null>(null);
  async function reveal(withAnswer: boolean, selfAssessment?: boolean) {
    if (withAnswer && onGrade) {
      setBusy(true);
      setError("");
      try {
        setJudgement(await onGrade(q, myAnswer, selfAssessment));
      } catch {
        setError("답안을 저장하지 못했어요. 입력한 답을 유지했으니 다시 확인해주세요.");
        return;
      } finally {
        setBusy(false);
      }
    }
    setRevealed(true);
    setRevealedWithoutAnswer(!withAnswer);
  }

  // 본문 근거 없이 AI가 추론한 정답. UI 전반에 "추정" 경고를 단다.
  const isAiGuess = q.answerSource === "ai";
  const isMC = q.kind === "multiple-choice";
  const answerKeys = pastExamAnswerKeys(q.answer);
  const multiple = answerKeys.length > 1 || /모두\s*고르|복수\s*정답/u.test(q.stem);
  const selectedKeys = pastExamAnswerKeys(myAnswer);
  const isCorrect = judgement
    ? !judgement.pending && judgement.result.correct
    : revealed && isMC && pastExamCorrect(myAnswer, q.answer);
  const displayKey = (key: string) => {
    const choice = q.choices?.find((c) => c.key === key);
    return !canShufflePastChoices(q) && choice?.sourceLabel
      ? choice.sourceLabel
      : String.fromCharCode(65 + (q.choices?.findIndex((c) => c.key === key) ?? 0));
  };
  const displayAnswer = isMC ? answerKeys.map(displayKey).join(", ") : q.answer;
  const displaySubmitted = isMC ? selectedKeys.map(displayKey).join(", ") : myAnswer;

  return (
    <article
      data-question-id={q.id}
      className="elev-1 rounded-[12px] bg-white p-5 sm:p-6"
      style={{
        ["--ribbon-color" as string]: q.needsManualCheck
          ? "var(--color-apple-muted)"
          : "var(--color-urgent)",
      }}
    >
      <div className="flex items-baseline gap-3">
        <span
          className="text-[11px] wght-620 uppercase tracking-[0.06em] text-[var(--color-apple-muted)]"
          style={{ letterSpacing: "0.06em" }}
        >
          문제 {displayNumber ?? q.id} · {kindLabel(q.kind)}
          {multiple ? " · 복수 정답" : ""}
          {q.sourceNumber ? ` · 원문 ${q.sourceNumber}번` : ""}
        </span>
        {q.sourcePageNum != null && (
          <span
            className="text-[11px] wght-450 tabular-nums text-[var(--color-apple-muted)]"
            style={{ letterSpacing: "-0.012em" }}
          >
            p.{q.sourcePageNum}
          </span>
        )}
        {q.needsManualCheck && (
          <span
            className="text-[11px] wght-560 text-[var(--color-apple-action)]"
            style={{ letterSpacing: "-0.012em" }}
          >
            ⚠ 확인 필요
          </span>
        )}
        {isAiGuess && (
          <span
            className="rounded-full bg-[var(--color-apple-action-soft)] px-2 py-0.5 text-[10.5px] wght-620 text-[var(--color-apple-action)]"
            style={{ letterSpacing: "-0.008em" }}
          >
            AI 추정
          </span>
        )}
      </div>

      <p
        className="mt-3 whitespace-pre-wrap text-[15px] leading-[1.6] wght-560 text-[var(--color-apple-ink)]"
        style={{ letterSpacing: "-0.012em" }}
      >
        {q.stem}
      </p>

      {/* 객관식 보기 */}
      {isMC && q.choices && (
        <ul className="mt-4 flex flex-col gap-1.5">
          {q.choices.map((c) => {
            const selected = selectedKeys.includes(c.key);
            const isAnswerKey = revealed && answerKeys.includes(c.key);
            return (
              <li key={c.key}>
                <button
                  type="button"
                  data-choice-key={c.key}
                  aria-pressed={selected}
                  onClick={() => {
                    if (!revealed)
                      setMyAnswer(
                        multiple
                          ? (selected
                              ? selectedKeys.filter((k) => k !== c.key)
                              : [...selectedKeys, c.key]
                            )
                              .sort()
                              .join(", ")
                          : c.key,
                      );
                  }}
                  disabled={revealed}
                  className={`flex w-full items-baseline gap-3 rounded-[8px] border px-3 py-2 text-left text-[13.5px] leading-[1.5] transition-colors ${
                    isAnswerKey
                      ? "border-[var(--color-apple-action)] bg-[var(--color-apple-action-soft)]"
                      : selected
                        ? "border-[var(--color-apple-ink)] bg-[var(--color-apple-pearl)]"
                        : "border-[var(--color-apple-hairline)] bg-white hover:border-[var(--color-apple-ink)]/30"
                  }`}
                  style={{ letterSpacing: "-0.012em" }}
                >
                  <span
                    className={`shrink-0 text-[12px] wght-620 ${
                      isAnswerKey
                        ? "text-[var(--color-apple-action)]"
                        : "text-[var(--color-apple-muted)]"
                    }`}
                  >
                    {displayKey(c.key)}.
                  </span>
                  <span className="text-[var(--color-apple-ink)]">
                    {c.text}
                    {revealed && c.sourceLabel && (
                      <small className="ml-2 text-[var(--color-apple-muted)]">
                        (원문 {c.sourceLabel})
                      </small>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {/* 단답형·서술형 입력 */}
      {!isMC && !revealed && (
        <div className="mt-4">
          <textarea
            value={myAnswer}
            onChange={(e) => setMyAnswer(e.target.value)}
            rows={q.kind === "essay" ? 4 : 1}
            aria-label={q.kind === "essay" ? "서술형 답안" : "단답형 답안"}
            placeholder={q.kind === "short-answer" ? "정답을 적어보세요" : "본인 답안을 적어보세요"}
            className="w-full resize-none rounded-[8px] border border-[var(--color-apple-hairline)] bg-white px-3 py-2 text-[14px] leading-[1.5] wght-450 text-[var(--color-apple-ink)] outline-none focus:border-[var(--color-apple-action)] placeholder:text-[var(--color-apple-muted)]/55"
            style={{ letterSpacing: "-0.012em" }}
          />
        </div>
      )}

      {/* 액션 — revealed=false면 두 가지 진입로 */}
      {!revealed && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => reveal(true)}
            disabled={!myAnswer.trim() || busy}
            className="inline-flex items-center rounded-full bg-accent px-4 py-1.5 text-[13px] wght-560 text-on-accent transition-opacity hover:opacity-90 disabled:opacity-30"
            style={{ letterSpacing: "-0.012em" }}
          >
            {busy ? "저장·채점 중…" : "확인"}
          </button>
          <button
            type="button"
            onClick={() => reveal(false)}
            className="text-[12.5px] wght-450 text-[var(--color-apple-muted)] hover:text-[var(--color-apple-ink)]"
            style={{ letterSpacing: "-0.012em" }}
          >
            그냥 정답 보기
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-3 text-sm text-[var(--color-urgent-strong)]">
          {error}
        </p>
      )}
      {/* 정답·해설 — revealed 시에만 */}
      {revealed && (
        <div className="mt-5 border-t border-[var(--color-apple-hairline-soft)] pt-4">
          {/* 본인 답 입력 안 했으면 안내 한 줄 — 객관식·서술형 둘 다 노출 */}
          {revealedWithoutAnswer && (
            <p
              className="mb-3 text-[11.5px] wght-450 text-[var(--color-apple-muted)]"
              style={{ letterSpacing: "-0.012em" }}
            >
              본인 답 없이 정답을 봤어요. 다음엔 적어보고 비교하는 게 학습에 더 도움 돼요.
            </p>
          )}

          {/* AI 추정 정답 경고 (CLAUDE.md §4) — 본문에 답이 없어 모델이 추론한 답. */}
          {isAiGuess && q.answer != null && (
            <div className="mb-3 rounded-[8px] border border-[var(--color-apple-action)]/30 bg-[var(--color-apple-action-soft)] px-3 py-2">
              <p
                className="text-[12px] leading-[1.5] wght-560 text-[var(--color-apple-action)]"
                style={{ letterSpacing: "-0.012em" }}
              >
                자료 본문에 답이 없어 AI가 추정한 정답이에요.{" "}
                <strong className="wght-700">틀릴 수 있으니</strong> 반드시 본인이 검토·확인하세요.
              </p>
            </div>
          )}

          {!isMC && myAnswer && (
            <p className="mb-4 whitespace-pre-wrap rounded-lg bg-[var(--color-apple-pearl)] p-3 text-sm">
              내 답안: {myAnswer}
            </p>
          )}
          {/* 객관식이면 현재 보기 순서의 정답, 그 외에는 원문 답안 */}
          {q.answer != null ? (
            <>
              <p
                className="text-[11px] wght-620 uppercase tracking-[0.06em]"
                style={{ letterSpacing: "0.06em", color: "var(--color-apple-action)" }}
              >
                {isAiGuess ? "AI 추정 정답" : "정답"}
              </p>
              <p
                className="mt-1 text-[14px] leading-[1.6] wght-560 text-[var(--color-apple-ink)]"
                style={{ letterSpacing: "-0.012em" }}
              >
                {displayAnswer}
                {isMC && myAnswer && !judgement?.pending && (
                  <span
                    className={`ml-2 text-[12px] wght-560 ${
                      isCorrect
                        ? "text-[var(--color-apple-success)]"
                        : "text-[var(--color-urgent-strong)]"
                    }`}
                  >
                    {isCorrect
                      ? isAiGuess
                        ? "✓ AI 추정과 일치"
                        : "✓ 맞췄어요"
                      : `✗ 본인 답: ${displaySubmitted}`}
                  </span>
                )}
              </p>
            </>
          ) : (
            <p
              className="text-[12.5px] wght-450 text-[var(--color-apple-muted)]"
              style={{ letterSpacing: "-0.012em" }}
            >
              자료에 정답이 명시되어 있지 않아요. 본인이 자료를 다시 확인해 주세요.
            </p>
          )}

          <button
            type="button"
            className="mb-3 block min-h-11 text-sm underline"
            onClick={() => {
              onRetry?.();
              setJudgement(null);
              setMyAnswer("");
              setRevealed(false);
              setRevealedWithoutAnswer(false);
            }}
          >
            이 문제 다시 풀기
          </button>
          {judgement?.pending && (
            <div className="mb-4 rounded-lg border p-3 text-sm leading-relaxed">
              <p>{judgement.reason} 아직 오답 통계에 넣지 않았어요.</p>
              <div className="mt-2 flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={busy}
                  className="min-h-11 underline"
                  onClick={() => reveal(true, true)}
                >
                  원문과 비교해 맞았어요
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className="min-h-11 underline"
                  onClick={() => reveal(true, false)}
                >
                  다시 공부할 문제로 저장
                </button>
              </div>
            </div>
          )}
          {judgement && !judgement.pending && (
            <p role="status" className="mb-3 text-sm">
              {judgement.result.correct ? "정답으로 저장했어요." : "오답으로 저장했어요."}{" "}
              {judgement.result.gradingNote}
            </p>
          )}
          {q.explanation && (
            <>
              <p
                className="mt-4 text-[11px] wght-620 uppercase tracking-[0.06em] text-[var(--color-apple-muted)]"
                style={{ letterSpacing: "0.06em" }}
              >
                해설 · 보기 번호는 원문 기준
              </p>
              <p
                className="mt-1 whitespace-pre-wrap text-[13.5px] leading-[1.65] wght-450 text-[var(--color-apple-ink)]"
                style={{ letterSpacing: "-0.012em" }}
              >
                {q.explanation}
              </p>
            </>
          )}
        </div>
      )}
    </article>
  );
}

function kindLabel(kind: ExamExtractedQuestionT["kind"]): string {
  if (kind === "multiple-choice") return "객관식";
  if (kind === "short-answer") return "단답형";
  return "서술형";
}
