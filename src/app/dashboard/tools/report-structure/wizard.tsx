"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Kbd } from "@/components/primitives";
import {
  type AssignmentEditor,
  WizardDraft,
  WizardReferences,
  WizardReview,
} from "@/components/wizard-draft";
import {
  AiDraftNotice,
  RewriteInOwnWordsButton,
  useRewriteInEditor,
} from "@/components/wizard-shell";
import { REPORT_TYPES, type ReportType } from "@/lib/assignment-types";
import { useJob } from "@/lib/hooks/use-job";
import { isImeComposing } from "@/lib/ime";
import { keyedItems } from "@/lib/keyed-items";
import { ownWordsStorageKey, ownWordsSyncId } from "@/lib/own-words";
import type { ReportStructureOutputT } from "@/lib/schemas";
import { cn } from "@/lib/utils";
import {
  WIZARD_MATERIAL_LIMIT,
  WIZARD_NOTES_LIMIT,
  WIZARD_RUBRIC_LIMIT,
} from "@/lib/wizard-limits";
import {
  NumericChoice,
  OutputChoice,
  type OutputMode,
  RequestReview,
  ResultTabs,
} from "./work-controls";

export interface CourseOption {
  id: string;
  name: string;
  color: string | null;
}

export interface MaterialOption {
  id: string;
  title: string;
  type: string;
  courseId: string | null;
  pageCount: number | null;
}

type Audience = "교수님" | "조교" | "학우 발표용";

const TYPE_HINT: Record<ReportType, string> = {
  분석: "현상 → 원인 → 영향",
  비평: "대상 요약 → 강점·약점 → 평가",
  주장: "주장 → 근거 → 반론 → 재반박",
  비교: "기준 → A → B → 종합",
  "사례 연구": "사례 → 맥락 → 분석 → 일반화",
  "조사 보고": "목적 → 방법 → 결과 → 시사점",
  "실험 보고": "가설 → 재현 절차 → 결과 표 → 불확실성",
  "프로젝트 제안": "문제 → 대안 비교 → 실행 → 판단 기준",
};

const PAGE_PRESETS = [1, 2, 3, 4, 6, 8] as const;
const AUDIENCE_OPTIONS: Audience[] = ["교수님", "조교", "학우 발표용"];
const AUDIENCE_HINT: Record<Audience, string> = {
  교수님: "비판 수용·반론 자세",
  조교: "채점 기준 충족 우선",
  "학우 발표용": "짧고 명확하게",
};

interface Answers {
  topic: string;
  reportType: ReportType | null;
  targetPages: string;
  audience: Audience | null;
  constraints: string;
  additionalRequest: string;
  outputMode: OutputMode;
  materialIds: Set<string>;
}

const STEP_LABELS = ["주제", "유형·분량", "제출 조건", "자료·결과"] as const;

export function Wizard({
  courses,
  materials,
  ownerId,
}: {
  courses: CourseOption[];
  materials: MaterialOption[];
  /** Keeps the student's edits of the result on this device. */
  ownerId?: string;
}) {
  const [step, setStep] = useState<0 | 1 | 2 | 3>(0);
  const [answers, setAnswers] = useState<Answers>({
    topic: "",
    reportType: null,
    targetPages: "4",
    audience: null,
    constraints: "",
    additionalRequest: "",
    outputMode: "outline",
    materialIds: new Set(),
  });
  const [jobId, setJobId] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submitting = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const topicInputRef = useRef<HTMLInputElement>(null);
  const constraintsInputRef = useRef<HTMLTextAreaElement>(null);

  const { job, error: pollError } = useJob(jobId);

  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);
  const groupedMaterials = useMemo(() => {
    const groups = new Map<string | null, MaterialOption[]>();
    for (const m of materials) {
      const list = groups.get(m.courseId) ?? [];
      list.push(m);
      groups.set(m.courseId, list);
    }
    return Array.from(groups.entries());
  }, [materials]);

  useEffect(() => {
    if (step === 0 && window.matchMedia("(min-width: 768px)").matches) {
      topicInputRef.current?.focus({ preventScroll: true });
    }
    if (step === 2) constraintsInputRef.current?.focus({ preventScroll: true });
  }, [step]);

  const isRunning =
    jobId !== null &&
    !pollError &&
    (job?.status === "pending" || job?.status === "running" || !job);
  const isDone = job?.status === "done";

  const output = isDone
    ? ((job.result as { output?: ReportStructureOutputT } | null)?.output ?? null)
    : null;
  const errorMsg = submitError ?? pollError ?? (job?.status === "error" ? job.errorMessage : null);

  const canStep1 = answers.topic.trim().length >= 2;
  const pages = Number(answers.targetPages);
  const canStep2 = answers.reportType !== null && pages >= 1 && pages <= 20;
  const canStep3 = answers.audience !== null;

  async function handleSubmit() {
    setSubmitError(null);
    if (!canStep1 || !canStep2 || !answers.reportType || !answers.audience) {
      setSubmitError("주제, 리포트 유형, 1~20쪽 목표 분량과 청중을 확인해 주세요.");
      return;
    }
    if (submitting.current) return;
    submitting.current = true;
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/wizards/report-structure", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: answers.topic.trim(),
          reportType: answers.reportType,
          targetPages: pages,
          audience: answers.audience,
          constraints: answers.constraints.trim() || undefined,
          notes: answers.additionalRequest.trim() || undefined,
          outputMode: answers.outputMode,
          materialIds: Array.from(answers.materialIds),
        }),
      });
      const j = (await res.json()) as { ok: boolean; jobId?: string; error?: string };
      if (!res.ok || !j.ok || !j.jobId) {
        setSubmitError(j.error ?? "시작에 실패했어요");
        return;
      }
      setJobId(j.jobId);
    } catch (e) {
      setSubmitError(e instanceof Error ? e.message : "네트워크 오류");
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
    }
  }

  function resetToForm() {
    setJobId(null);
    setSubmitError(null);
    setStep(3);
  }

  function toggleMaterial(id: string) {
    setAnswers((prev) => {
      const next = new Set(prev.materialIds);
      if (next.has(id)) next.delete(id);
      else if (next.size < WIZARD_MATERIAL_LIMIT) next.add(id);
      return { ...prev, materialIds: next };
    });
  }

  if (output) {
    if (answers.reportType && answers.audience) {
      return (
        <ReportStructureResultCard
          output={output}
          draftKey={ownerId ? ownWordsStorageKey(ownerId, "report-structure", output) : undefined}
          syncId={ownerId ? ownWordsSyncId("report-structure", output) : undefined}
          syncOwnerId={ownerId}
          topic={answers.topic}
          reportType={answers.reportType}
          targetPages={pages}
          outputMode={answers.outputMode}
          audience={answers.audience}
          onRestart={resetToForm}
        />
      );
    }
  }

  if (isRunning) {
    return <RunningCard topic={answers.topic} />;
  }

  return (
    <div className="rounded-[18px] bg-white p-7 sm:p-10">
      <ProgressHeader step={step} />

      {step === 0 && (
        <StepTopic
          topic={answers.topic}
          setTopic={(v) => setAnswers((p) => ({ ...p, topic: v }))}
          inputRef={topicInputRef}
          onNext={() => canStep1 && setStep(1)}
          canNext={canStep1}
        />
      )}

      {step === 1 && (
        <StepTypePages
          reportType={answers.reportType}
          setReportType={(v) => setAnswers((p) => ({ ...p, reportType: v }))}
          targetPages={answers.targetPages}
          setTargetPages={(v) => setAnswers((p) => ({ ...p, targetPages: v }))}
          onBack={() => setStep(0)}
          onNext={() => canStep2 && setStep(2)}
          canNext={canStep2}
        />
      )}

      {step === 2 && (
        <StepAudienceConstraints
          audience={answers.audience}
          setAudience={(v) => setAnswers((p) => ({ ...p, audience: v }))}
          constraints={answers.constraints}
          setConstraints={(v) => setAnswers((p) => ({ ...p, constraints: v }))}
          constraintsInputRef={constraintsInputRef}
          onBack={() => setStep(1)}
          onNext={() => canStep3 && setStep(3)}
          canNext={canStep3}
        />
      )}

      {step === 3 && (
        <StepMaterials
          groupedMaterials={groupedMaterials}
          courseMap={courseMap}
          selectedIds={answers.materialIds}
          toggleMaterial={toggleMaterial}
          additionalRequest={answers.additionalRequest}
          setAdditionalRequest={(v) => setAnswers((p) => ({ ...p, additionalRequest: v }))}
          summary={answers}
          setOutputMode={(mode) => setAnswers((previous) => ({ ...previous, outputMode: mode }))}
          onBack={() => setStep(2)}
          onSubmit={handleSubmit}
          errorMsg={errorMsg}
          isSubmitting={isSubmitting}
        />
      )}
    </div>
  );
}

/* ─── steps ─────────────────────────── */

function StepTopic({
  topic,
  setTopic,
  inputRef,
  onNext,
  canNext,
}: {
  topic: string;
  setTopic: (v: string) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onNext: () => void;
  canNext: boolean;
}) {
  return (
    <>
      <StepQuestion
        question="리포트 주제는 무엇인가요?"
        hint="한 줄로. 예: '조선 후기 실학의 사회 변화 분석'"
      />
      <input
        ref={inputRef}
        aria-label="리포트 주제"
        type="text"
        value={topic}
        onChange={(e) => setTopic(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !isImeComposing(e.nativeEvent) && canNext) onNext();
        }}
        placeholder="리포트 주제를 한 줄로"
        maxLength={200}
        className="mt-8 w-full border-b border-[var(--color-apple-hairline)] bg-transparent pb-3 text-[18px] wght-560 text-[var(--color-apple-ink)] placeholder:wght-450 placeholder:text-[var(--color-apple-muted)] focus:border-[var(--color-apple-action)] focus-visible:outline-none sm:text-[20px]"
        style={{ letterSpacing: "-0.012em" }}
      />
      <ActionRow>
        <PrimaryButton onClick={onNext} disabled={!canNext}>
          다음 단계
        </PrimaryButton>
        <span className="ml-auto hidden items-center gap-1.5 text-[11px] wght-450 text-[var(--color-apple-muted)] sm:inline-flex">
          <Kbd>Enter</Kbd>
          다음
        </span>
      </ActionRow>
    </>
  );
}

function StepTypePages({
  reportType,
  setReportType,
  targetPages,
  setTargetPages,
  onBack,
  onNext,
  canNext,
}: {
  reportType: ReportType | null;
  setReportType: (v: ReportType) => void;
  targetPages: string;
  setTargetPages: (v: string) => void;
  onBack: () => void;
  onNext: () => void;
  canNext: boolean;
}) {
  return (
    <>
      <StepQuestion
        question="어떤 종류의 리포트인가요?"
        hint="과제에 맞는 글의 구조와 목표 분량을 고르세요."
      />
      <div className="mt-6 flex flex-col gap-6">
        <FieldGroup label="리포트 유형">
          <div className="grid gap-2 sm:grid-cols-2">
            {REPORT_TYPES.map((opt) => {
              const active = reportType === opt;
              return (
                <ChoiceButton key={opt} active={active} onClick={() => setReportType(opt)}>
                  <span className="wght-560">{opt}</span>
                  <span className="text-[11.5px] wght-450 text-[var(--color-apple-muted)]">
                    {TYPE_HINT[opt]}
                  </span>
                </ChoiceButton>
              );
            })}
          </div>
        </FieldGroup>

        <NumericChoice
          label="목표 분량"
          value={targetPages}
          onChange={setTargetPages}
          presets={PAGE_PRESETS}
          min={1}
          max={20}
          unit="쪽"
          step="any"
        />
      </div>
      <ActionRow>
        <SecondaryButton onClick={onBack}>← 이전</SecondaryButton>
        <PrimaryButton onClick={onNext} disabled={!canNext}>
          다음 단계
        </PrimaryButton>
      </ActionRow>
    </>
  );
}

function StepAudienceConstraints({
  audience,
  setAudience,
  constraints,
  setConstraints,
  constraintsInputRef,
  onBack,
  onNext,
  canNext,
}: {
  audience: Audience | null;
  setAudience: (v: Audience) => void;
  constraints: string;
  setConstraints: (v: string) => void;
  constraintsInputRef: React.RefObject<HTMLTextAreaElement | null>;
  onBack: () => void;
  onNext: () => void;
  canNext: boolean;
}) {
  return (
    <>
      <StepQuestion
        question="누가 읽나요? 평가 기준은요?"
        hint="청중으로 톤·깊이가, 제약으로 가점 포인트가 정해져요"
      />
      <div className="mt-6 flex flex-col gap-6">
        <FieldGroup label="청중">
          <div className="grid gap-2 sm:grid-cols-3">
            {AUDIENCE_OPTIONS.map((opt) => {
              const active = audience === opt;
              return (
                <ChoiceButton key={opt} active={active} onClick={() => setAudience(opt)}>
                  <span className="wght-560">{opt}</span>
                  <span className="text-[11.5px] wght-450 text-[var(--color-apple-muted)]">
                    {AUDIENCE_HINT[opt]}
                  </span>
                </ChoiceButton>
              );
            })}
          </div>
        </FieldGroup>

        <FieldGroup label="제출 양식·평가 기준 (선택)">
          <textarea
            ref={constraintsInputRef}
            aria-label="제출 양식과 평가 기준"
            rows={4}
            value={constraints}
            onChange={(e) => setConstraints(e.target.value)}
            placeholder="예: 서론–비교 기준–사례 A·B–결론 순서, APA 7, 원문 근거 2개"
            maxLength={WIZARD_RUBRIC_LIMIT}
            className="w-full rounded-[10px] border border-[var(--color-apple-hairline)] px-3.5 py-2.5 text-[14px] wght-450 text-[var(--color-apple-ink)] placeholder:text-[var(--color-apple-muted)] focus:border-[var(--color-apple-action)] focus:outline-none"
            style={{ letterSpacing: "-0.012em" }}
          />
          <p className="mt-1.5 text-[11.5px] wght-450 text-[var(--color-apple-muted)]">
            교수님이 준 목차와 인용 방식을 넣으면 해당 기준을 중심으로 정리해요.
          </p>
        </FieldGroup>
      </div>
      <ActionRow>
        <SecondaryButton onClick={onBack}>← 이전</SecondaryButton>
        <PrimaryButton onClick={onNext} disabled={!canNext}>
          다음 단계
        </PrimaryButton>
      </ActionRow>
    </>
  );
}

function StepMaterials({
  groupedMaterials,
  courseMap,
  selectedIds,
  toggleMaterial,
  additionalRequest,
  setAdditionalRequest,
  summary,
  setOutputMode,
  onBack,
  onSubmit,
  errorMsg,
  isSubmitting,
}: {
  groupedMaterials: [string | null, MaterialOption[]][];
  courseMap: Map<string, CourseOption>;
  selectedIds: Set<string>;
  toggleMaterial: (id: string) => void;
  additionalRequest: string;
  setAdditionalRequest: (v: string) => void;
  summary: Answers;
  setOutputMode: (mode: OutputMode) => void;
  onBack: () => void;
  onSubmit: () => void;
  errorMsg: string | null;
  isSubmitting: boolean;
}) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const groups = groupedMaterials
    .map(([courseId, list]) => ({
      courseId,
      list: list.filter(
        (material) =>
          selectedIds.has(material.id) ||
          `${material.title} ${courseId ? (courseMap.get(courseId)?.name ?? "") : "강의 미배정"}`
            .toLowerCase()
            .includes(term),
      ),
    }))
    .filter(({ list }) => list.length > 0);
  const hasMaterials = groupedMaterials.length > 0;

  return (
    <>
      <StepQuestion
        question="참고 자료를 선택해 주세요"
        hint="자료와 본인 메모를 함께 넣으면 근거가 확인된 부분부터 초안을 만들어요."
      />

      {hasMaterials ? (
        <div className="mt-8 flex flex-col gap-5">
          <p className="text-[12px] wght-560 text-[var(--color-apple-muted)]">
            {selectedIds.size} / {WIZARD_MATERIAL_LIMIT}개 선택
          </p>
          <label className="flex flex-col gap-1.5 text-sm">
            자료 검색
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="자료 제목 또는 강의명"
              className="rounded-xl border border-[var(--color-apple-hairline)] px-3 py-2"
            />
          </label>
          {groups.length === 0 && (
            <p className="text-sm" role="status">
              일치하는 자료가 없어요.
            </p>
          )}
          <div className="flex max-h-[28rem] flex-col gap-5 overflow-auto">
            {groups.map(({ courseId, list }) => {
              const course = courseId ? courseMap.get(courseId) : null;
              const courseLabel = course?.name ?? "강의 미배정";
              return (
                <section key={courseId ?? "none"}>
                  <header className="mb-2 flex items-center gap-2">
                    <span
                      aria-hidden
                      className="inline-block h-3 w-0.5 rounded-sm"
                      style={{ backgroundColor: course?.color ?? "#a5a5a8" }}
                    />
                    <h3
                      className="text-[12px] wght-620 text-[var(--color-apple-ink)]"
                      style={{ letterSpacing: "-0.012em" }}
                    >
                      {courseLabel}
                    </h3>
                    <span className="text-[11px] wght-450 text-[var(--color-apple-muted)]">
                      {list.length}개
                    </span>
                  </header>
                  <ul className="flex flex-col gap-1.5">
                    {list.map((m) => {
                      const checked = selectedIds.has(m.id);
                      const limitHit = !checked && selectedIds.size >= WIZARD_MATERIAL_LIMIT;
                      return (
                        <li key={m.id}>
                          <label
                            className={cn(
                              "flex items-center gap-3 rounded-[10px] border px-3 py-2.5 transition-colors",
                              limitHit
                                ? "cursor-not-allowed border-[var(--color-apple-hairline-soft)] opacity-50"
                                : "cursor-pointer",
                              checked
                                ? "border-[var(--color-apple-action)] bg-[var(--color-apple-action)]/[0.04]"
                                : "border-[var(--color-apple-hairline)] hover:bg-[var(--color-apple-pearl)]",
                            )}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={limitHit}
                              onChange={() => toggleMaterial(m.id)}
                              className="sr-only"
                            />
                            <CheckBox checked={checked} />
                            <span
                              className="min-w-0 flex-1 truncate text-[13px] wght-450 text-[var(--color-apple-ink)]"
                              style={{ letterSpacing: "-0.012em" }}
                            >
                              {m.title}
                            </span>
                            {m.pageCount && (
                              <span className="shrink-0 text-[11px] wght-450 tabular-nums text-[var(--color-apple-muted)]">
                                {m.pageCount}쪽
                              </span>
                            )}
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="mt-8 rounded-[12px] bg-[var(--color-apple-pearl)] px-4 py-3.5">
          <p
            className="text-[13px] wght-450 leading-[1.6] text-[var(--color-apple-muted)]"
            style={{ letterSpacing: "-0.012em" }}
          >
            업로드된 자료가 없어요. 자료 없이도 구조는 짜드리지만 인용 단서가 빠집니다.
          </p>
        </div>
      )}

      <AdditionalRequestField
        value={additionalRequest}
        onChange={setAdditionalRequest}
        placeholder="예: 두 사례의 차이는 기술보다 도입 환경에 있다고 봤어요. 인터뷰 결과와 수치가 엇갈린 부분을 비교하고 싶어요."
      />

      <OutputChoice value={summary.outputMode} onChange={setOutputMode} kind="report" />
      <SummaryBox summary={summary} />

      {errorMsg && (
        <p role="alert" className="mt-5 text-[12.5px] wght-450 text-[var(--color-urgent-strong)]">
          {errorMsg}
        </p>
      )}

      <ActionRow>
        <SecondaryButton onClick={onBack}>← 이전</SecondaryButton>
        <PrimaryButton onClick={onSubmit} disabled={isSubmitting}>
          {isSubmitting
            ? "시작하는 중…"
            : summary.outputMode === "draft"
              ? "Word 초안 만들기"
              : "목차와 작성 가이드 만들기"}
        </PrimaryButton>
      </ActionRow>
    </>
  );
}

/**
 * 마지막 단계의 자유 입력 — "추가 요청 사항". constraints에 합쳐서 모델에 전달.
 */
function AdditionalRequestField({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  const id = useId();
  return (
    <div className="mt-6 flex flex-col gap-2">
      <label
        htmlFor={id}
        className="flex items-center gap-1.5 text-[11.5px] wght-560 text-[var(--color-apple-muted)]"
      >
        내 주장·조사 메모 (선택)
      </label>
      <textarea
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        rows={3}
        maxLength={WIZARD_NOTES_LIMIT}
        className="w-full resize-none rounded-[10px] border border-[var(--color-apple-hairline)] bg-white px-3.5 py-2.5 text-[13.5px] wght-450 text-[var(--color-apple-ink)] placeholder:text-[var(--color-apple-muted)] focus:border-[var(--color-apple-action)] focus:outline-none"
        style={{ letterSpacing: "-0.012em" }}
      />
      <p className="text-[11.5px] wght-450 text-[var(--color-apple-muted)]">
        내가 관찰한 점, 비교할 기준, 잠정 결론을 적어 주세요.
      </p>
    </div>
  );
}

function SummaryBox({ summary }: { summary: Answers }) {
  return (
    <RequestReview
      fields={[
        { label: "주제", value: summary.topic.trim() },
        { label: "유형과 분량", value: `${summary.reportType} · ${summary.targetPages}쪽` },
        { label: "읽는 사람", value: summary.audience ?? "" },
        { label: "연결한 자료", value: `${summary.materialIds.size}개` },
        ...(summary.constraints.trim()
          ? [{ label: "제출 조건", value: summary.constraints.trim() }]
          : []),
      ]}
      file={summary.outputMode === "draft" ? "Word 초안" : "Word 작성 가이드"}
    />
  );
}

function RunningCard({ topic }: { topic: string }) {
  return (
    <div className="rounded-[18px] bg-white p-7 sm:p-10">
      <p className="text-[11.5px] wght-560 text-[var(--color-apple-muted)]">만드는 중</p>
      <h2
        className="mt-2 text-[20px] leading-[1.3] wght-620 text-[var(--color-apple-ink)] sm:text-[22px]"
        style={{ letterSpacing: "-0.012em" }}
      >
        {topic} 리포트 구조를 짜고 있어요
      </h2>
      <div className="mt-6 flex items-center gap-3">
        <Spinner />
        <span
          className="text-[13px] wght-450 text-[var(--color-apple-muted)]"
          style={{ letterSpacing: "-0.012em" }}
        >
          섹션별 흐름·각 섹션 핵심 질문·체크리스트까지. 40초~1분쯤 걸려요.
        </span>
      </div>
    </div>
  );
}

/* ─── Result Card (export — history detail이 재사용) ─── */

export function ReportStructureResultCard({
  output,
  topic,
  reportType,
  targetPages,
  audience,
  onRestart,
  outputMode,
  draftKey,
  syncId,
  syncOwnerId,
  assignment,
}: {
  output: ReportStructureOutputT;
  topic: string;
  reportType: ReportType;
  targetPages: number;
  audience: Audience;
  onRestart?: () => void;
  outputMode?: OutputMode;
  draftKey?: string;
  syncId?: string;
  syncOwnerId?: string;
  assignment?: AssignmentEditor;
}) {
  const rewrite = useRewriteInEditor(1);
  if (output.rejected) {
    return (
      <div className="rounded-[18px] bg-white p-7 sm:p-9">
        <p className="text-[12px] wght-560 text-[var(--color-urgent-strong)]">구조 추천 불가</p>
        <h2
          className="mt-3 text-[22px] leading-[1.2] wght-620 text-[var(--color-apple-ink)] sm:text-[26px]"
          style={{ letterSpacing: "-0.012em" }}
        >
          {output.reason}
        </h2>
        {onRestart && (
          <div className="mt-7">
            <SecondaryButton onClick={onRestart}>다시 시도 →</SecondaryButton>
          </div>
        )}
      </div>
    );
  }

  const guide =
    outputMode === "outline" || (!outputMode && !output.sections.some((part) => part.draft));
  const totalPages = output.sections.reduce((a, s) => a + s.estimatedPages, 0);

  return (
    <div className="fade-up flex flex-col gap-6">
      <AiDraftNotice />
      {/* Hero */}
      <section className="rounded-[18px] bg-white p-7 sm:p-9">
        <p className="text-[12px] wght-560 text-[var(--color-apple-action)]">
          {guide ? "작성 가이드" : "리포트 초안"} · {output.sections.length}개 항목 ·{" "}
          {Number(totalPages.toFixed(2))}쪽 배분
        </p>
        <h2
          className="mt-3 text-[24px] leading-[1.2] wght-620 text-[var(--color-apple-ink)] sm:text-[28px]"
          style={{ letterSpacing: "-0.012em" }}
        >
          {topic}
        </h2>
        <p
          className="mt-2 text-[13px] wght-450 text-[var(--color-apple-muted)]"
          style={{ letterSpacing: "-0.012em" }}
        >
          {reportType} · {targetPages}쪽 · 청중 {audience}
        </p>
        <div className="mt-6">
          <RewriteInOwnWordsButton onClick={rewrite.openEditor} />
        </div>
      </section>

      <ResultTabs
        label="리포트 결과 보기"
        active={rewrite.tab}
        onActiveChange={rewrite.setTab}
        panels={[
          {
            label: "목차·작성 가이드",
            content: (
              <>
                {/* Thesis */}
                <section className="rounded-[18px] bg-white p-7 sm:p-9">
                  <h3 className="text-[12px] wght-560 text-[var(--color-apple-muted)]">
                    전체 흐름
                  </h3>
                  <p
                    className="mt-3 text-[15px] leading-[1.6] wght-450 text-[var(--color-apple-ink)] sm:text-[16px]"
                    style={{ letterSpacing: "-0.012em" }}
                  >
                    {output.thesis}
                  </p>
                </section>

                {/* Sections */}
                <section className="rounded-[18px] bg-white p-7 sm:p-9">
                  <h3
                    className="text-[18px] wght-620 text-[var(--color-apple-ink)] sm:text-[20px]"
                    style={{ letterSpacing: "-0.012em" }}
                  >
                    섹션별 가이드
                  </h3>
                  <ol className="mt-6 flex flex-col gap-7">
                    {output.sections.map((s) => (
                      <li key={s.order} className="flex gap-4">
                        <span
                          className="w-9 shrink-0 text-[22px] wght-620 tabular-nums text-[var(--color-apple-hairline)]"
                          style={{ letterSpacing: "-0.024em" }}
                        >
                          {String(s.order).padStart(2, "0")}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                            <h4
                              className="text-[15px] wght-620 text-[var(--color-apple-ink)] sm:text-[16px]"
                              style={{ letterSpacing: "-0.012em" }}
                            >
                              {s.title}
                            </h4>
                            <span className="text-[11px] wght-560 tabular-nums text-[var(--color-apple-muted)]">
                              {s.estimatedPages}쪽
                            </span>
                          </div>
                          <p className="mt-1 text-[12px] wght-560 text-[var(--color-apple-action)]">
                            {s.purpose}
                          </p>
                          <div className="mt-3">
                            <p className="text-[10.5px] wght-700 text-[var(--color-apple-muted)]">
                              본인이 답할 질문
                            </p>
                            <ul
                              className="mt-2 flex flex-col gap-1.5 text-[13.5px] leading-[1.55] wght-450 text-[var(--color-apple-ink)]"
                              style={{ letterSpacing: "-0.012em" }}
                            >
                              {keyedItems(s.keyQuestions).map(
                                ({ item: q, key: contentKey0 }, i) => (
                                  <li key={contentKey0} className="flex gap-2">
                                    <span className="shrink-0 wght-560 text-[var(--color-apple-action)]">
                                      {i + 1}.
                                    </span>
                                    <span>{q}</span>
                                  </li>
                                ),
                              )}
                            </ul>
                          </div>
                          {s.citationHint && (
                            <div className="mt-3 rounded-[8px] border-l-2 border-[var(--color-apple-hairline)] bg-[var(--color-apple-pearl)] px-3 py-2">
                              <p className="text-[10.5px] wght-700 text-[var(--color-apple-muted)]">
                                인용 단서
                              </p>
                              <p
                                className="mt-0.5 text-[12.5px] wght-450 leading-[1.55] text-[var(--color-apple-ink)]"
                                style={{ letterSpacing: "-0.012em" }}
                              >
                                {s.citationHint}
                              </p>
                            </div>
                          )}
                          <WizardReferences references={s.references} assignment={assignment} />
                        </div>
                      </li>
                    ))}
                  </ol>
                </section>
              </>
            ),
          },
          {
            label: "편집·다운로드",
            content: (
              <div ref={rewrite.editorRef} tabIndex={-1} className="outline-none">
                <WizardDraft
                  title={topic}
                  format="docx"
                  label={guide ? "Word 작성 가이드" : "리포트 초안 편집"}
                  guide={guide}
                  draftKey={draftKey}
                  syncId={syncId}
                  syncOwnerId={syncOwnerId}
                  assignment={assignment}
                  parts={output.sections.map((part) => ({
                    id: part.order,
                    heading: part.title,
                    text: guide ? [part.purpose, ...part.keyQuestions].join("\n") : part.draft,
                    references: part.references,
                    table: part.table,
                  }))}
                />
              </div>
            ),
          },
          {
            label: "제출 점검",
            content: (
              <>
                <WizardReview checks={output.rubricChecks} notes={output.evidenceNotes} />
                {/* Pre-write checks */}
                <section className="rounded-[18px] bg-white p-7 sm:p-9">
                  <h3
                    className="text-[18px] wght-620 text-[var(--color-apple-ink)] sm:text-[20px]"
                    style={{ letterSpacing: "-0.012em" }}
                  >
                    본문 쓰기 전 체크
                  </h3>
                  <ul className="mt-4 flex flex-col gap-2.5">
                    {keyedItems(output.preWriteChecks).map(({ item: c, key: contentKey1 }) => (
                      <li
                        key={contentKey1}
                        className="flex gap-2 text-[13.5px] wght-450 leading-[1.6] text-[var(--color-apple-ink)]"
                        style={{ letterSpacing: "-0.012em" }}
                      >
                        <span aria-hidden className="text-[var(--color-apple-action)]">
                          →
                        </span>
                        <span>{c}</span>
                      </li>
                    ))}
                  </ul>
                </section>

                {/* Pitfalls */}
                <section className="rounded-[18px] bg-white p-7 sm:p-9">
                  <h3
                    className="text-[18px] wght-620 text-[var(--color-apple-ink)] sm:text-[20px]"
                    style={{ letterSpacing: "-0.012em" }}
                  >
                    자주 빠지는 함정
                  </h3>
                  <ul className="mt-4 flex flex-col gap-2.5">
                    {keyedItems(output.commonPitfalls).map(({ item: p, key: contentKey2 }) => (
                      <li
                        key={contentKey2}
                        className="flex gap-2 text-[13.5px] wght-450 leading-[1.6] text-[var(--color-apple-ink)]"
                        style={{ letterSpacing: "-0.012em" }}
                      >
                        <span aria-hidden className="text-[var(--color-urgent-strong)]">
                          ⚠
                        </span>
                        <span>{p}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              </>
            ),
          },
        ]}
      />

      {/* Tail warning + restart */}
      <AiDraftNotice />
      <div className="flex flex-wrap items-center justify-end gap-3">
        {onRestart && <SecondaryButton onClick={onRestart}>요청 수정</SecondaryButton>}
        <RewriteInOwnWordsButton onClick={rewrite.openEditor} />
      </div>
    </div>
  );
}

/* ─── shared primitives ─── */

function ProgressHeader({ step }: { step: 0 | 1 | 2 | 3 }) {
  const progress = (step + 1) / STEP_LABELS.length;
  return (
    <>
      <div
        className="flex items-center gap-3 text-[12px] wght-560"
        style={{ letterSpacing: "-0.012em" }}
      >
        <span className="tabular-nums text-[var(--color-apple-ink)]">
          {String(step + 1).padStart(2, "0")}
        </span>
        <div className="relative h-1 flex-1 overflow-hidden rounded-full bg-[var(--color-apple-hairline)]">
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-[var(--color-apple-action)] transition-all duration-300"
            style={{ width: `${progress * 100}%` }}
          />
        </div>
        <span className="tabular-nums text-[var(--color-apple-muted)]">
          {String(STEP_LABELS.length).padStart(2, "0")}
        </span>
      </div>
      <ul
        className="mt-5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] wght-450"
        style={{ letterSpacing: "-0.012em" }}
      >
        {STEP_LABELS.map((label, i) => (
          <li
            key={label}
            aria-current={i === step ? "step" : undefined}
            className={cn(
              "inline-flex items-center gap-1",
              i === step
                ? "wght-560 text-[var(--color-apple-ink)]"
                : i < step
                  ? "text-[var(--color-apple-action)]"
                  : "text-[var(--color-apple-muted)]",
            )}
          >
            {i < step && <CheckIcon />}
            {label}
            {i < STEP_LABELS.length - 1 && (
              <span className="ml-3 text-[var(--color-apple-hairline)]">·</span>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

function StepQuestion({ question, hint }: { question: string; hint: string }) {
  return (
    <div className="mt-6 sm:mt-8">
      <h2
        className="text-[24px] leading-[1.2] wght-620 text-[var(--color-apple-ink)] sm:text-[28px]"
        style={{ letterSpacing: "-0.012em" }}
      >
        {question}
      </h2>
      <p
        className="mt-3 text-[14px] leading-[1.55] wght-450 text-[var(--color-apple-muted)] sm:text-[15px]"
        style={{ letterSpacing: "-0.022em" }}
      >
        {hint}
      </p>
    </div>
  );
}

function FieldGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2.5">
      <span className="text-[11.5px] wght-560 text-[var(--color-apple-muted)]">{label}</span>
      {children}
    </div>
  );
}

function ChoiceButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex flex-col items-start gap-1 rounded-[12px] border px-4 py-3.5 text-left text-[14px] transition-colors",
        active
          ? "border-[var(--color-apple-action)] bg-[var(--color-apple-action-soft)]"
          : "border-[var(--color-apple-hairline-soft)] bg-white hover:border-[var(--color-apple-hairline)] hover:bg-[var(--color-apple-pearl)]",
      )}
      style={{ letterSpacing: "-0.012em" }}
    >
      {children}
    </button>
  );
}

function ActionRow({ children }: { children: React.ReactNode }) {
  return <div className="mt-9 flex flex-wrap items-center gap-x-3 gap-y-2">{children}</div>;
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
      className={cn(
        "group inline-flex h-[44px] items-center justify-center rounded-lg px-5 text-[14px] wght-560 transition-all duration-150 active:scale-[0.97]",
        disabled
          ? "cursor-not-allowed bg-[var(--color-apple-hairline)] text-white"
          : "bg-[var(--color-apple-action)] text-on-accent hover:bg-[var(--color-apple-action-hover)]",
      )}
      style={{ letterSpacing: "-0.012em" }}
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
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex h-[44px] items-center justify-center rounded-lg border border-[var(--color-apple-hairline)] px-4 text-[13px] wght-450 text-[var(--color-apple-muted)] transition-all hover:border-[var(--color-apple-ink)] hover:text-[var(--color-apple-ink)] disabled:opacity-40"
      style={{ letterSpacing: "-0.012em" }}
    >
      {children}
    </button>
  );
}

function CheckBox({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border",
        checked
          ? "border-[var(--color-apple-action)] bg-[var(--color-apple-action)] text-on-accent"
          : "border-[var(--color-apple-hairline)] bg-white",
      )}
    >
      {checked && (
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
          <title>아이콘</title>
          <path
            d="M1.5 5 L4 7.5 L8.5 2.5"
            stroke="currentColor"
            strokeWidth="1.6"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </span>
  );
}

function Spinner() {
  return (
    <span
      aria-hidden
      className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-[1.5px] border-[var(--color-apple-action)]/30 border-t-[var(--color-apple-action)]"
    />
  );
}

function CheckIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden>
      <title>아이콘</title>
      <path
        d="M2 5.2l2 2L8 3"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
