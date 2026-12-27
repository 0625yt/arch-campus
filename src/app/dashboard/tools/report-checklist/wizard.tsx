"use client";

import { cloneElement, isValidElement, type ReactElement, useId, useRef, useState } from "react";
import { JobCheckError } from "@/components/job-check-error";
import { SoftLoader } from "@/components/soft-loader";
import { ToolSteps } from "@/components/tool-form";
import form from "@/components/tool-form.module.css";
import { WizardWatermark } from "@/components/wizard-shell";
import { clientErrorMessage } from "@/lib/client-error";
import { useJob } from "@/lib/hooks/use-job";
import { draftKeyFor, useSessionDraft } from "@/lib/hooks/use-session-draft";
import { keyedItems } from "@/lib/keyed-items";
import type { ChecklistOutputT, ChecklistRequirementT } from "@/lib/schemas";

type Step = 1 | 2;

const CATEGORY_LABEL: Record<ChecklistRequirementT["category"], string> = {
  분량: "분량",
  형식: "형식",
  내용: "내용",
  참고문헌: "참고문헌",
  마감: "마감",
  제출방식: "제출방식",
  평가기준: "평가기준",
  기타: "기타",
};

export function ReportChecklistWizard({ ownerId }: { ownerId?: string }) {
  const [step, setStep] = useState<Step>(1);
  const [assignmentTitle, setAssignmentTitle] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [noticeText, setNoticeText] = useState("");
  const [extraNotes, setExtraNotes] = useState("");
  const [jobId, setJobId] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const submitting = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { job, error: pollError, retry } = useJob(jobId);

  useSessionDraft(
    draftKeyFor(ownerId, "report-checklist"),
    { step, assignmentTitle, dueAt, noticeText, extraNotes, jobId },
    (saved) => {
      if (saved.assignmentTitle) setAssignmentTitle(saved.assignmentTitle);
      if (saved.dueAt) setDueAt(saved.dueAt);
      if (saved.noticeText) setNoticeText(saved.noticeText);
      if (saved.extraNotes) setExtraNotes(saved.extraNotes);
      if (saved.jobId) {
        setJobId(saved.jobId);
        setStep(2);
      }
    },
  );

  const canSubmit = assignmentTitle.trim().length > 0 && noticeText.trim().length >= 30;

  const isRunning =
    jobId !== null &&
    !pollError &&
    (job?.status === "pending" || job?.status === "running" || !job);
  const isDone = job?.status === "done";

  const output = isDone
    ? ((job.result as { output?: ChecklistOutputT } | null)?.output ?? null)
    : null;
  const errorMsg = submitError ?? (job?.status === "error" ? job.errorMessage : null);

  async function handleSubmit() {
    if (submitting.current) return;
    submitting.current = true;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch("/api/wizards/report-checklist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assignmentTitle: assignmentTitle.trim(),
          dueAt: dueAt.trim() || null,
          noticeText: noticeText.trim(),
          extraNotes: extraNotes.trim() || undefined,
        }),
      });
      const j = (await res.json()) as { ok: boolean; jobId?: string; error?: string };
      if (!res.ok || !j.ok || !j.jobId) {
        setSubmitError(j.error ?? "시작에 실패했어요");
        return;
      }
      setJobId(j.jobId);
      setStep(2);
    } catch (e) {
      setSubmitError(clientErrorMessage(e, "연결이 잠깐 끊겼어요. 다시 시도해 주세요."));
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
    }
  }

  function resetToForm() {
    setJobId(null);
    setSubmitError(null);
    setStep(1);
  }

  if (output) {
    return <ReportChecklistResultCard output={output} onRestart={resetToForm} ownerId={ownerId} />;
  }

  return (
    <div className="min-w-0">
      <ToolSteps labels={["공지 넣기", "체크리스트"]} step={step - 1} />

      {step === 1 && (
        <FormStep
          assignmentTitle={assignmentTitle}
          setAssignmentTitle={setAssignmentTitle}
          dueAt={dueAt}
          setDueAt={setDueAt}
          noticeText={noticeText}
          setNoticeText={setNoticeText}
          extraNotes={extraNotes}
          setExtraNotes={setExtraNotes}
          onSubmit={handleSubmit}
          canSubmit={canSubmit}
          isRunning={isSubmitting || Boolean(isRunning)}
          errorMsg={errorMsg}
        />
      )}

      {step === 2 && (
        <RunningStep
          assignmentTitle={assignmentTitle}
          isRunning={Boolean(isRunning)}
          errorMsg={errorMsg}
          onRetry={resetToForm}
          pollError={pollError}
          onCheckAgain={retry}
        />
      )}
    </div>
  );
}

/* ─────────── Step Header ─────────── */

/* ─────────── Step 1: 폼 ─────────── */

function FormStep(props: {
  assignmentTitle: string;
  setAssignmentTitle: (v: string) => void;
  dueAt: string;
  setDueAt: (v: string) => void;
  noticeText: string;
  setNoticeText: (v: string) => void;
  extraNotes: string;
  setExtraNotes: (v: string) => void;
  onSubmit: () => void;
  canSubmit: boolean;
  isRunning: boolean;
  errorMsg: string | null;
}) {
  const noticeLength = props.noticeText.trim().length;
  const tooShort = noticeLength > 0 && noticeLength < 30;

  return (
    <div className="flex flex-col gap-7">
      <Field label="과제 이름" required>
        <input
          type="text"
          value={props.assignmentTitle}
          onChange={(e) => props.setAssignmentTitle(e.target.value)}
          placeholder="예: 운영체제 1차 리포트"
          className={inputClass}
          maxLength={120}
        />
      </Field>

      <Field label="마감 (선택)">
        <input
          type="datetime-local"
          value={props.dueAt}
          onChange={(e) => props.setDueAt(e.target.value)}
          className={inputClass}
        />
        <p className="mt-1.5 text-[13px] wght-450 text-[var(--color-apple-muted)]">
          공지에 적힌 마감보다 여기 적은 날짜를 먼저 써요.
        </p>
      </Field>

      <Field label="교수님 공지 본문" required>
        <textarea
          value={props.noticeText}
          onChange={(e) => props.setNoticeText(e.target.value)}
          placeholder="LMS 공지, 이메일, Word 본문을 그대로 붙여 주세요. 분량, 인용, 제출 방식, 평가 기준이 다 들어있을수록 좋아요."
          rows={10}
          maxLength={12_000}
          className={`${textareaClass}`}
        />
        <p
          className={`mt-1.5 text-[13px] wght-450 ${
            tooShort ? "text-[var(--color-urgent-strong)]" : "text-[var(--color-apple-muted)]"
          }`}
        >
          {noticeLength.toLocaleString()}자 / 30자 이상 필요
          {tooShort && ", 30자보다 짧아요"}
        </p>
      </Field>

      <Field label="추가 요청 사항 (선택)">
        <textarea
          value={props.extraNotes}
          onChange={(e) => props.setExtraNotes(e.target.value)}
          placeholder="예: 강의 끝에 '인용 양식 꼭 Chicago' 강조, 분량 엄격, 표 1개 이상"
          rows={3}
          maxLength={2000}
          className={`${textareaClass}`}
        />
        <p className="mt-1.5 text-[13px] wght-450 text-[var(--color-apple-muted)]">
          비워두면 위 공지만으로 만들어요. 교수님이 말로 강조한 점이나 내가 살리고 싶은 점을 적으면
          체크리스트에 반영돼요.
        </p>
      </Field>

      {props.errorMsg && (
        <p className="text-[14px] wght-450 text-[var(--color-urgent-strong)]">{props.errorMsg}</p>
      )}

      <div className="mt-2 flex items-center justify-end gap-3">
        <PrimaryButton onClick={props.onSubmit} disabled={!props.canSubmit || props.isRunning}>
          {props.isRunning && <Spinner />}
          {props.isRunning ? "체크리스트 만드는 중…" : "체크리스트 만들기"}
        </PrimaryButton>
      </div>
    </div>
  );
}

/* ─────────── Step 2: 진행 화면 ─────────── */

function RunningStep({
  assignmentTitle,
  isRunning,
  errorMsg,
  onRetry,
  pollError,
  onCheckAgain,
}: {
  assignmentTitle: string;
  isRunning: boolean;
  errorMsg: string | null;
  onRetry: () => void;
  pollError: string | null;
  onCheckAgain: () => void;
}) {
  return (
    <div className="flex flex-col gap-6 py-4">
      <div className="rounded-[12px] bg-[var(--color-apple-pearl)] px-4 py-3.5">
        <p className="text-[13px] wght-560 text-[var(--color-apple-muted)]">만드는 중</p>
        <p
          className="mt-2 text-[14px] wght-560 text-[var(--color-apple-ink)]"
          style={{ letterSpacing: "-0.012em" }}
        >
          {assignmentTitle || "과제"} 체크리스트
        </p>
      </div>

      {isRunning && (
        <div className="flex items-center gap-3 text-[13px] wght-450 text-[var(--color-apple-muted)]">
          <Spinner />
          <span>
            공지에서 요구사항을 추출하고 있어요. 30초~1분쯤 걸려요. 다른 메뉴 가도 됩니다.
          </span>
        </div>
      )}

      <JobCheckError error={pollError} onRetry={onCheckAgain} className="" />

      {errorMsg && (
        <div className="flex flex-col gap-3">
          <p className="text-[13px] wght-450 text-[var(--color-urgent-strong)]">{errorMsg}</p>
          <SecondaryButton onClick={onRetry}>입력 다시 하기</SecondaryButton>
        </div>
      )}
    </div>
  );
}

/* ─────────── Result Card ─────────── */

export function ReportChecklistResultCard({
  output,
  onRestart,
  ownerId,
}: {
  output: ChecklistOutputT;
  onRestart?: () => void;
  ownerId?: string;
}) {
  const [checked, setChecked] = useState<Set<string>>(() => new Set());
  // Ticks belong to this checklist only, so its headline is stored with them.
  const headline = output.rejected ? "" : output.headline;
  useSessionDraft(
    draftKeyFor(ownerId, "report-checklist-ticks"),
    { headline, ticks: [...checked] },
    (saved) => {
      if (saved.headline === headline && saved.ticks) setChecked(new Set(saved.ticks));
    },
  );
  if (output.rejected) {
    return (
      <div className="min-w-0">
        <p className="text-[14px] wght-560 text-[var(--color-urgent-strong)]">
          체크리스트 추출 불가
        </p>
        <h2
          className="mt-3 text-[20px] leading-[1.3] wght-620 text-[var(--color-apple-ink)] sm:text-[22px]"
          style={{ letterSpacing: "-0.012em" }}
        >
          {output.reason}
        </h2>
        {onRestart && (
          <div className="mt-7">
            <PrimaryButton onClick={onRestart}>다시 입력</PrimaryButton>
          </div>
        )}
      </div>
    );
  }

  const grouped = groupRequirements(output.requirements);

  return (
    <div className="flex flex-col gap-6 fade-up">
      {/* Hero */}
      <header className="min-w-0">
        <p className="text-[14px] wght-560 text-[var(--color-apple-action)]">요약</p>
        <h2
          className="mt-3 text-[24px] leading-[1.2] wght-620 text-[var(--color-apple-ink)] sm:text-[28px]"
          style={{ letterSpacing: "-0.012em" }}
        >
          {output.headline}
        </h2>
      </header>

      {/* Top risks */}
      <section className="min-w-0">
        <h3
          className="text-[18px] wght-620 text-[var(--color-apple-ink)] sm:text-[20px]"
          style={{ letterSpacing: "-0.012em" }}
        >
          가장 먼저 챙길 것
        </h3>
        <ol className="mt-4 flex flex-col gap-3">
          {keyedItems(output.topRisks).map(({ item: r, key: contentKey0 }, i) => (
            <li
              key={contentKey0}
              className="flex gap-3 rounded-[12px] bg-[var(--color-urgent-soft)] px-4 py-3"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--color-urgent)] text-[13px] wght-700 tabular-nums text-white">
                {i + 1}
              </span>
              <span
                className="text-[14px] leading-[1.55] wght-560 text-[var(--color-urgent-strong)]"
                style={{ letterSpacing: "-0.012em" }}
              >
                {r}
              </span>
            </li>
          ))}
        </ol>
      </section>

      {/* Grouped requirements */}
      <section className="min-w-0">
        <h3
          className="text-[18px] wght-620 text-[var(--color-apple-ink)] sm:text-[20px]"
          style={{ letterSpacing: "-0.012em" }}
        >
          제출 요건 확인
        </h3>
        <p className="mt-2 text-sm tabular-nums text-[var(--color-apple-muted)]" aria-live="polite">
          {checked.size} / {output.requirements.length}개 확인
        </p>
        <div className="mt-5 flex flex-col gap-6">
          {grouped.map(([cat, list]) => (
            <div key={cat}>
              <p className="text-[13px] wght-560 text-[var(--color-apple-muted)]">
                {CATEGORY_LABEL[cat]}
              </p>
              <ul className="mt-2.5 flex flex-col gap-3">
                {keyedItems(list).map(({ item: req, key: contentKey1 }) => (
                  <li
                    key={contentKey1}
                    className="border-b border-[var(--color-apple-hairline-soft)] pb-3 last:border-0 last:pb-0"
                  >
                    <label className="flex cursor-pointer items-baseline gap-2">
                      <input
                        type="checkbox"
                        checked={checked.has(contentKey1)}
                        onChange={(event) => {
                          const complete = event.target.checked;
                          setChecked((previous) => {
                            const next = new Set(previous);
                            if (complete) next.add(contentKey1);
                            else next.delete(contentKey1);
                            return next;
                          });
                        }}
                      />
                      <WeightBadge weight={req.weight} />
                      <span className="flex-1 text-[14px] leading-[1.4] wght-620 text-[var(--color-apple-ink)]">
                        {req.title}
                      </span>
                    </label>
                    <p
                      className="mt-1.5 text-[14px] leading-[1.55] wght-450 text-[var(--color-apple-muted)]"
                      style={{ letterSpacing: "-0.012em" }}
                    >
                      {req.why}
                    </p>
                    <p className="mt-2 rounded-[8px] border-l-2 border-[var(--color-apple-hairline)] bg-[var(--color-apple-pearl)] px-3 py-2 text-[14px] wght-450 italic leading-[1.5] text-[var(--color-apple-muted)]">
                      공지 인용: &quot;{req.quote}&quot;
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* Self questions */}
      <section className="min-w-0">
        <h3
          className="text-[18px] wght-620 text-[var(--color-apple-ink)] sm:text-[20px]"
          style={{ letterSpacing: "-0.012em" }}
        >
          쓰기 전 스스로 답할 질문
        </h3>
        <ul className="mt-4 flex flex-col gap-2.5">
          {keyedItems(output.selfQuestions).map(({ item: q, key: contentKey2 }) => (
            <li
              key={contentKey2}
              className="flex gap-2 text-[15px] wght-450 leading-[1.6] text-[var(--color-apple-ink)]"
              style={{ letterSpacing: "-0.012em" }}
            >
              <span>{q}</span>
            </li>
          ))}
        </ul>
      </section>

      {output.openQuestions && output.openQuestions.length > 0 && (
        <section className="min-w-0">
          <h3
            className="text-[18px] wght-620 text-[var(--color-apple-ink)] sm:text-[20px]"
            style={{ letterSpacing: "-0.012em" }}
          >
            교수님께 확인할 것
          </h3>
          <ul className="mt-4 flex flex-col gap-2.5">
            {keyedItems(output.openQuestions).map(({ item: q, key: contentKey3 }) => (
              <li
                key={contentKey3}
                className="flex gap-2 text-[15px] wght-450 leading-[1.6] text-[var(--color-apple-muted)]"
                style={{ letterSpacing: "-0.012em" }}
              >
                <span aria-hidden>·</span>
                <span>{q}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Watermark + restart */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex-1">
          <WizardWatermark modelText={output.watermark} />
        </div>
        {onRestart && <SecondaryButton onClick={onRestart}>다른 과제</SecondaryButton>}
      </div>
    </div>
  );
}

function groupRequirements(
  list: ChecklistRequirementT[],
): [ChecklistRequirementT["category"], ChecklistRequirementT[]][] {
  const ORDER: ChecklistRequirementT["category"][] = [
    "마감",
    "제출방식",
    "분량",
    "형식",
    "참고문헌",
    "내용",
    "평가기준",
    "기타",
  ];
  const map = new Map<ChecklistRequirementT["category"], ChecklistRequirementT[]>();
  for (const req of list) {
    const cur = map.get(req.category) ?? [];
    cur.push(req);
    map.set(req.category, cur);
  }
  return ORDER.flatMap((cat) => {
    const items = map.get(cat);
    if (!items || items.length === 0) return [];
    // weight high가 위로
    const sorted = [...items].sort((a, b) => weightRank(a.weight) - weightRank(b.weight));
    return [[cat, sorted] as [ChecklistRequirementT["category"], ChecklistRequirementT[]]];
  });
}

function weightRank(w: ChecklistRequirementT["weight"]): number {
  return w === "high" ? 0 : w === "mid" ? 1 : 2;
}

/* ─────────── Primitives ─────────── */

function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  const controlId = useId();
  return (
    <label htmlFor={controlId} className="flex flex-col gap-2.5">
      <span className="flex items-center gap-1.5 text-[16px] wght-620 text-fg">
        {label}
        {required && (
          <span className="text-[13px] wght-560 text-[var(--color-urgent-strong)]">필수</span>
        )}
      </span>
      {isValidElement(children)
        ? cloneElement(children as ReactElement<{ id?: string }>, { id: controlId })
        : children}
    </label>
  );
}

function PrimaryButton({
  children,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`${form.go} max-sm:flex-1`}
    >
      {children}
    </button>
  );
}

function SecondaryButton({
  children,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={form.soft}>
      {children}
    </button>
  );
}

function Spinner() {
  return <SoftLoader size={12} />;
}

function WeightBadge({ weight }: { weight: ChecklistRequirementT["weight"] }) {
  const map = {
    high: { label: "감점직결", color: "var(--color-urgent)" },
    mid: { label: "주의", color: "var(--color-apple-action)" },
    low: { label: "참고", color: "var(--color-apple-muted)" },
  } as const;
  const { label, color } = map[weight];
  return (
    <span
      className="inline-flex items-center rounded-full px-2 py-0.5 text-[13px] wght-700 text-white"
      style={{ backgroundColor: color }}
    >
      {label}
    </span>
  );
}

const inputClass = form.field;

// Textareas size by their rows; the fixed control height would crop them to one line.
const textareaClass = form.field;
