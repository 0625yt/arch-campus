"use client";

import { ArrowRight, LoaderCircle, Paperclip } from "lucide-react";
import {
  type FormEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { QuizCompositionEditor } from "@/components/quiz-composition-editor";
import { TypeInText } from "@/components/type-in-text";
import { clientErrorMessage } from "@/lib/client-error";
import { ANSWER_FORMATS, type ExamMaterial } from "@/lib/course-exam";
import {
  applyInstructionProposal,
  type InstructionProposalT,
  instructionRequest,
} from "@/lib/exam-instructions";
import { KIND_LABELS, QUIZ_KINDS, resolveQuizComposition } from "@/lib/quiz-composition";
import styles from "./exam.module.css";

const NOTICE_EXAMPLE = "예: 시험 범위는 3~6주차. 이론을 사례에 적용하는 문제가 나와요.";

type ProposalPatch = ReturnType<typeof applyInstructionProposal>;

export function InstructionReview({
  courseId,
  text,
  materials,
  disabled,
  editing,
  sourceHeader,
  settingsRef,
  settingsStatus,
  settings,
  onTextChange,
  onApply,
  onPendingChange,
}: {
  courseId: string;
  text: string;
  materials: ExamMaterial[];
  disabled: boolean;
  editing: boolean;
  sourceHeader: ReactNode;
  settingsRef: RefObject<HTMLElement | null>;
  settingsStatus: ReactNode;
  settings: (preview: InstructionProposalT | null) => ReactNode;
  onTextChange: (text: string) => void;
  onApply: (patch: ProposalPatch, text: string) => void;
  onPendingChange: (pending: boolean) => void;
}) {
  const fileId = useId();
  const noticeInput = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState<{
    proposal: InstructionProposalT;
    source: string;
    warnings: string[];
    hasComposition: boolean;
  } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [compositionPending, setCompositionPending] = useState(false);
  const [examRequest, setExamRequest] = useState("");
  const proposal = draft?.proposal;
  const reviewing = draft !== null;
  useEffect(() => {
    if (reviewing) {
      settingsRef.current?.focus({ preventScroll: true });
      settingsRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [reviewing, settingsRef]);
  const composition =
    proposal?.compositionBasis === "questions" && proposal.composition
      ? resolveQuizComposition(proposal.composition)
      : null;

  function preparePatch(proposal: InstructionProposalT, request: string) {
    const patch = applyInstructionProposal(proposal, materials, request.trim());
    if (patch.examRequest.length > 2000) {
      throw new Error("추가 조건을 2,000자 이내로 줄여주세요.");
    }
    if (
      !patch.items.length &&
      patch.totalPoints === null &&
      patch.timeMinutes === null &&
      !patch.examComposition &&
      !patch.examRequest &&
      !Object.values(patch.noticeHighlights).some(Boolean)
    ) {
      throw new Error("반영할 조건이 없어요. 안내문을 다시 입력하거나 설정값을 직접 수정해주세요.");
    }
    return patch;
  }

  async function analyze(file?: File) {
    setBusy(true);
    setError("");
    onPendingChange(true);
    try {
      if (file && file.size > 4_000_000) throw new Error("안내 파일은 4MB 이내로 올려주세요.");
      const body = file ? new FormData() : null;
      if (body && file) body.append("file", file);
      const response = await fetch(`/api/courses/${courseId}/exam-instructions`, {
        method: "POST",
        ...(body
          ? { body }
          : { headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error ?? "시험 안내를 읽지 못했어요.");
      const proposal: InstructionProposalT = result.proposal;
      const warnings: string[] = result.warnings;
      const source = file ? result.text : text;
      const request = instructionRequest(proposal);
      if (!warnings.length) {
        try {
          const patch = preparePatch(proposal, request);
          onPendingChange(false);
          onApply(patch, source);
          return;
        } catch (err) {
          warnings.push(clientErrorMessage(err, "설정 값을 확인해 주세요."));
        }
      }
      setDraft({
        proposal,
        source,
        warnings,
        hasComposition: proposal.compositionBasis !== "none",
      });
      setExamRequest(request);
    } catch (err) {
      setError(clientErrorMessage(err, "시험 안내를 읽지 못했어요."));
      onPendingChange(false);
    } finally {
      setBusy(false);
    }
  }

  function edit(patch: Partial<InstructionProposalT>) {
    setDraft((previous) =>
      previous ? { ...previous, proposal: { ...previous.proposal, ...patch } } : previous,
    );
    setError("");
  }

  function editItem(index: number, patch: Partial<InstructionProposalT["items"][number]>) {
    if (proposal) {
      edit({
        items: proposal.items.map((item, n) => (n === index ? { ...item, ...patch } : item)),
      });
    }
  }

  function closeDraft() {
    setDraft(null);
    setCompositionPending(false);
    setError("");
    onPendingChange(false);
  }

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    const candidate = draft.proposal;
    const verified = {
      ...candidate,
      items: candidate.items.filter(
        (item) => item.points !== null && item.sourceRequirement?.trim() && item.answerFormat,
      ),
      compositionBasis:
        candidate.compositionBasis === "unclear" ||
        compositionPending ||
        (candidate.compositionBasis === "questions" && !composition?.ok)
          ? ("none" as const)
          : candidate.compositionBasis,
    };
    try {
      const patch = preparePatch(verified, examRequest);
      if (examRequest.trim() !== instructionRequest(candidate).trim()) {
        patch.noticeHighlights.scope = "";
        patch.noticeHighlights.focus = "";
      }
      onApply(patch, draft.source);
      closeDraft();
    } catch (err) {
      setError(clientErrorMessage(err, "설정 값을 확인해 주세요."));
    }
  }

  const composer = (
    <form
      className={styles.composer}
      onSubmit={(event) => {
        event.preventDefault();
        if (busy || disabled) return;
        if (text.trim().length < 5) {
          setError("시험 공지를 5자 이상 입력해 주세요.");
          noticeInput.current?.focus();
          return;
        }
        void analyze();
      }}
    >
      <label htmlFor="exam-instructions" className="sr-only">
        교수님 안내 원문
      </label>
      <div className={styles.noticeField}>
        <textarea
          id="exam-instructions"
          ref={noticeInput}
          rows={4}
          className={styles.noticeInput}
          maxLength={12000}
          value={text}
          disabled={disabled || busy}
          onChange={(event) => {
            setError("");
            onTextChange(event.currentTarget.value);
          }}
          placeholder={NOTICE_EXAMPLE}
        />
        {!text && (
          <span className={styles.noticeExample}>
            <TypeInText text={NOTICE_EXAMPLE} decorative />
          </span>
        )}
      </div>
      <div className={styles.importActions}>
        <button type="submit" className={styles.primary} disabled={disabled || busy}>
          {busy ? "분석 중…" : "공지 분석하기"}
          {busy ? (
            <LoaderCircle size={16} className="motion-safe:animate-spin" aria-hidden />
          ) : (
            <ArrowRight size={16} aria-hidden />
          )}
        </button>
        <label htmlFor={fileId} className={styles.fileUpload}>
          <Paperclip size={16} aria-hidden /> <span className="sr-only">파일 첨부</span>
          <input
            id={fileId}
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md,.docx"
            className="sr-only"
            disabled={disabled || busy}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file) void analyze(file);
            }}
          />
        </label>
      </div>
      {!draft && error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </form>
  );

  const review = draft && proposal && (
    <form onSubmit={apply} className={styles.draft} aria-label="시험 설정 초안">
      <div>
        <h3>공지에서 찾은 내용</h3>
        {proposal.summary && <p>{proposal.summary}</p>}
      </div>
      {draft.warnings.length > 0 && (
        <aside className={styles.reviewHint} aria-label="확인이 필요한 항목">
          <p>{draft.warnings[0]}</p>
        </aside>
      )}
      <details className={styles.disclosure}>
        <summary>세부 항목 수정</summary>
        <div className={styles.metrics}>
          <label>
            제한 시간 (분)
            <input
              type="number"
              min={1}
              max={600}
              value={proposal.timeMinutes ?? ""}
              placeholder="미기재"
              onChange={(e) =>
                edit({ timeMinutes: e.target.value ? Number(e.target.value) : null })
              }
            />
          </label>
          <label>
            총점
            <input
              type="number"
              min={0.5}
              max={1000}
              step={0.5}
              value={proposal.totalPoints ?? ""}
              placeholder="미기재"
              onChange={(e) =>
                edit({ totalPoints: e.target.value ? Number(e.target.value) : null })
              }
            />
          </label>
          <div className={styles.metric}>
            <span>문항별 조건</span>
            <strong>{proposal.items.length}개</strong>
          </div>
        </div>
        {draft.warnings.length > 1 && (
          <ul className={styles.warningList}>
            {[...new Set(draft.warnings)].map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        )}
        {draft.hasComposition && (
          <details className={styles.compactItem}>
            <summary>
              <strong>문제 유형 편집</strong>
              <span>
                {composition?.ok
                  ? QUIZ_KINDS.filter((kind) => composition.counts[kind] > 0)
                      .map((kind) => `${KIND_LABELS[kind]} ${composition.counts[kind]}문항`)
                      .join(" · ")
                  : proposal.compositionBasis === "points"
                    ? "배점 기준"
                    : proposal.compositionBasis === "none"
                      ? "유형 설정 보류"
                      : "구성 확인 필요"}
              </span>
            </summary>
            <div className={styles.fields}>
              <label>
                유형 구성 기준
                <select
                  value={proposal.compositionBasis}
                  onChange={(e) => {
                    setCompositionPending(false);
                    edit({
                      compositionBasis: e.target.value as InstructionProposalT["compositionBasis"],
                    });
                  }}
                >
                  <option value="unclear" disabled>
                    확인 필요
                  </option>
                  <option value="questions">문항 수 기준</option>
                  <option value="points">배점 기준</option>
                  <option value="none">유형 구성 보류</option>
                </select>
              </label>
              {proposal.compositionBasis === "questions" && (
                <QuizCompositionEditor
                  value={proposal.composition}
                  onChange={(composition) => edit({ composition })}
                  onPendingChange={setCompositionPending}
                />
              )}
            </div>
          </details>
        )}

        {proposal.items.length > 0 && (
          <div className={styles.itemList}>
            {proposal.items.map((item, index) => (
              <details
                key={item.number}
                className={styles.compactItem}
                data-needs-review={
                  item.points === null || !item.answerFormat || !item.sourceRequirement
                }
              >
                <summary>
                  <strong>
                    {item.number}번 · {item.label}
                  </strong>
                  <span>
                    {[
                      item.points === null ? "배점 확인" : `${item.points}점`,
                      item.answerFormat ? ANSWER_FORMATS[item.answerFormat] : "형식 확인",
                      item.sourceRequirement || "범위 확인",
                    ].join(" · ")}
                  </span>
                </summary>
                <div className={styles.fields}>
                  <label>
                    평가 내용
                    <input
                      value={item.label}
                      maxLength={300}
                      onChange={(e) => editItem(index, { label: e.target.value })}
                    />
                  </label>
                  <label>
                    배점
                    <input
                      type="number"
                      min={0.5}
                      max={100}
                      step={0.5}
                      value={item.points ?? ""}
                      onChange={(e) =>
                        editItem(index, { points: e.target.value ? Number(e.target.value) : null })
                      }
                    />
                  </label>
                  <label>
                    범위
                    <input
                      value={item.sourceRequirement ?? ""}
                      maxLength={300}
                      onChange={(e) => editItem(index, { sourceRequirement: e.target.value })}
                    />
                  </label>
                  <label>
                    답안 형식
                    <select
                      value={item.answerFormat ?? ""}
                      onChange={(e) =>
                        editItem(index, {
                          answerFormat: (e.target.value || null) as typeof item.answerFormat,
                        })
                      }
                    >
                      <option value="">확인 필요</option>
                      {Object.entries(ANSWER_FORMATS).map(([value, name]) => (
                        <option key={value} value={value}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={() => edit({ items: proposal.items.filter((_, n) => n !== index) })}
                  >
                    이 문항 제외
                  </button>
                </div>
              </details>
            ))}
          </div>
        )}

        <label>
          범위·제외 조건과 추가 요청
          <textarea
            rows={3}
            maxLength={2000}
            value={examRequest}
            onChange={(e) => {
              setExamRequest(e.target.value);
              setError("");
            }}
          />
        </label>
        <details className={styles.disclosure}>
          <summary>원문과 해석 근거</summary>
          <p className="whitespace-pre-wrap break-words">{draft.source}</p>
          <ul className="space-y-2">
            {proposal.conditions.map((condition) => (
              <li key={`${condition.quote}-${condition.interpretation}`}>
                <strong>{condition.interpretation}</strong>
                <blockquote>“{condition.quote}”</blockquote>
              </li>
            ))}
          </ul>
        </details>
      </details>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      <div className={styles.importActions}>
        <button type="submit" className={styles.primary}>
          확인된 내용 반영
        </button>
        <button type="button" className={styles.quietButton} onClick={closeDraft}>
          안내 다시 입력
        </button>
      </div>
    </form>
  );

  const original = draft?.source ?? text;
  return (
    <div className={styles.workspace} data-reading={(!editing && !draft) || undefined}>
      <section
        className={`${styles.section} ${styles.card} ${styles.importCard}`}
        aria-labelledby="exam-instructions-title"
      >
        {sourceHeader}
        {editing && !draft ? (
          composer
        ) : original ? (
          // biome-ignore lint/a11y/noNoninteractiveTabindex: Long notices scroll independently with the keyboard.
          <section className={styles.originalNotice} aria-label="공지 원문 내용" tabIndex={0}>
            {original}
          </section>
        ) : (
          <p className={styles.panelHint}>입력한 원문이 여기에 표시돼요.</p>
        )}
      </section>

      <section
        ref={settingsRef}
        tabIndex={-1}
        className={`${styles.section} ${styles.card} ${styles.settingsCard}`}
        aria-labelledby="exam-settings-title"
      >
        <div className={styles.heading}>
          <h2 id="exam-settings-title">시험 설정값</h2>
          {busy ? (
            <span className={styles.state} role="status">
              분석 중…
            </span>
          ) : draft ? (
            <span className={styles.state} data-dirty="true">
              검토 필요
            </span>
          ) : (
            settingsStatus
          )}
        </div>
        {settings(proposal ?? null)}
        {review}
      </section>
    </div>
  );
}
