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
import { useJob } from "@/lib/hooks/use-job";
import { isImeComposing } from "@/lib/ime";
import { keyedItems } from "@/lib/keyed-items";
import { ownWordsStorageKey, ownWordsSyncId } from "@/lib/own-words";
import type { PresentationOutputT } from "@/lib/schemas";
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
} from "../report-structure/work-controls";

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

type Audience = "교수님" | "동기" | "신입생" | "외부";
type Goal = "이해" | "설득" | "공유" | "토론 유도";

const AUDIENCE_OPTIONS: Audience[] = ["교수님", "동기", "신입생", "외부"];
const GOAL_OPTIONS: Goal[] = ["이해", "설득", "공유", "토론 유도"];
const DURATION_OPTIONS = [5, 10, 15, 20] as const;

interface Answers {
  topic: string;
  durationMin: string;
  slideCount: string;
  audience: Audience | null;
  goal: Goal | null;
  constraints: string;
  additionalRequest: string;
  outputMode: OutputMode;
  materialIds: Set<string>;
}

const STEP_LABELS = ["주제", "시간·청중", "발표 조건", "자료·결과"] as const;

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
    durationMin: "10",
    slideCount: "",
    audience: null,
    goal: null,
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
    ? ((job.result as { output?: PresentationOutputT } | null)?.output ?? null)
    : null;
  const errorMsg = submitError ?? pollError ?? (job?.status === "error" ? job.errorMessage : null);

  const canStep1 = answers.topic.trim().length >= 2;
  const duration = Number(answers.durationMin);
  const slides = answers.slideCount === "" ? undefined : Number(answers.slideCount);
  const validDuration = Number.isInteger(duration) && duration >= 3 && duration <= 40;
  const validSlides =
    slides === undefined || (Number.isInteger(slides) && slides >= 4 && slides <= 12);
  const canStep2 = answers.audience !== null && validDuration && validSlides;
  const canStep3 = answers.goal !== null;

  async function handleSubmit() {
    setSubmitError(null);
    if (!canStep1 || !canStep2 || !answers.audience || !answers.goal) {
      setSubmitError("주제, 시간, 슬라이드 수, 청중과 목적을 확인해 주세요.");
      return;
    }
    if (submitting.current) return;
    submitting.current = true;
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/wizards/presentation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: answers.topic.trim(),
          audience: answers.audience,
          durationMin: duration,
          slideCount: slides,
          goal: answers.goal,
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
    if (answers.audience && answers.goal) {
      return (
        <PresentationResultCard
          output={output}
          draftKey={ownerId ? ownWordsStorageKey(ownerId, "presentation", output) : undefined}
          syncId={ownerId ? ownWordsSyncId("presentation", output) : undefined}
          syncOwnerId={ownerId}
          topic={answers.topic}
          durationMin={duration}
          outputMode={answers.outputMode}
          audience={answers.audience}
          goal={answers.goal}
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
        <StepTimeAudience
          durationMin={answers.durationMin}
          setDuration={(v) => setAnswers((p) => ({ ...p, durationMin: v }))}
          slideCount={answers.slideCount}
          setSlideCount={(v) => setAnswers((p) => ({ ...p, slideCount: v }))}
          audience={answers.audience}
          setAudience={(v) => setAnswers((p) => ({ ...p, audience: v }))}
          onBack={() => setStep(0)}
          onNext={() => canStep2 && setStep(2)}
          canNext={canStep2}
        />
      )}

      {step === 2 && (
        <StepGoalConstraints
          goal={answers.goal}
          setGoal={(v) => setAnswers((p) => ({ ...p, goal: v }))}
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

/* ─────────── Step 0: 주제 ─────────── */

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
        question="어떤 주제로 발표하나요?"
        hint="한 줄로. 예: 'BST의 균형 유지 알고리즘'"
      />
      <input
        ref={inputRef}
        aria-label="발표 주제"
        type="text"
        value={topic}
        onChange={(e) => setTopic(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !isImeComposing(e.nativeEvent) && canNext) onNext();
        }}
        placeholder="발표 주제를 한 줄로"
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

/* ─────────── Step 1: 시간 + 청중 ─────────── */

function StepTimeAudience({
  durationMin,
  setDuration,
  slideCount,
  setSlideCount,
  audience,
  setAudience,
  onBack,
  onNext,
  canNext,
}: {
  durationMin: string;
  setDuration: (v: string) => void;
  slideCount: string;
  setSlideCount: (v: string) => void;
  audience: Audience | null;
  setAudience: (v: Audience) => void;
  onBack: () => void;
  onNext: () => void;
  canNext: boolean;
}) {
  return (
    <>
      <StepQuestion
        question="발표 시간과 청중을 알려주세요"
        hint="발표 시간과 장수를 정하면 슬라이드마다 시간을 배분해요."
      />
      <div className="mt-6 flex flex-col gap-6">
        <NumericChoice
          label="발표 시간"
          value={durationMin}
          onChange={setDuration}
          presets={DURATION_OPTIONS}
          min={3}
          max={40}
          unit="분"
        />
        <NumericChoice
          label="슬라이드 수"
          value={slideCount}
          onChange={setSlideCount}
          presets={[5, 8, 10]}
          min={4}
          max={12}
          unit="장"
          emptyByDefault
        />

        <FieldGroup label="청중">
          <div className="grid gap-2 sm:grid-cols-2">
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

const AUDIENCE_HINT: Record<Audience, string> = {
  교수님: "격식 + 깊이",
  동기: "친근 + 공감",
  신입생: "비유 풍부",
  외부: "배경부터 설명",
};

/* ─────────── Step 2: 목적 + 제약 ─────────── */

function StepGoalConstraints({
  goal,
  setGoal,
  constraints,
  setConstraints,
  constraintsInputRef,
  onBack,
  onNext,
  canNext,
}: {
  goal: Goal | null;
  setGoal: (v: Goal) => void;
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
        question="발표의 목적·제약은요?"
        hint="목적은 슬라이드 구조 방향을, 제약은 평가 기준에 들어가요"
      />
      <div className="mt-6 flex flex-col gap-6">
        <FieldGroup label="목적">
          <div className="grid gap-2 sm:grid-cols-2">
            {GOAL_OPTIONS.map((opt) => {
              const active = goal === opt;
              return (
                <ChoiceButton key={opt} active={active} onClick={() => setGoal(opt)}>
                  <span className="wght-560">{opt}</span>
                  <span className="text-[11.5px] wght-450 text-[var(--color-apple-muted)]">
                    {GOAL_HINT[opt]}
                  </span>
                </ChoiceButton>
              );
            })}
          </div>
        </FieldGroup>

        <FieldGroup label="평가 기준·제약 (선택)">
          <textarea
            ref={constraintsInputRef}
            aria-label="발표 양식과 평가 기준"
            rows={4}
            value={constraints}
            onChange={(e) => setConstraints(e.target.value)}
            placeholder="예: 실제 사례 30%, 비판적 시각 강조, 슬라이드 8장 이내"
            maxLength={WIZARD_RUBRIC_LIMIT}
            className="w-full rounded-[10px] border border-[var(--color-apple-hairline)] px-3.5 py-2.5 text-[14px] wght-450 text-[var(--color-apple-ink)] placeholder:text-[var(--color-apple-muted)] focus:border-[var(--color-apple-action)] focus:outline-none"
            style={{ letterSpacing: "-0.012em" }}
          />
          <p className="mt-1.5 text-[11.5px] wght-450 text-[var(--color-apple-muted)]">
            교수님이 강조하신 평가 기준을 그대로 넣으면 가점 슬라이드가 만들어져요.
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

const GOAL_HINT: Record<Goal, string> = {
  이해: "개념 전달 위주",
  설득: "주장 + 근거 흐름",
  공유: "리포트·결과 보고",
  "토론 유도": "쟁점 + 열린 질문",
};

/* ─────────── Step 3: 자료 + 제출 ─────────── */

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
        hint="자료와 본인 메모를 함께 넣으면 근거가 확인된 장부터 발표 대본을 만들어요."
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
            업로드된 자료가 아직 없어요. 자료 없이도 발표 구조는 짤 수 있지만, 인용 슬라이드가
            빠집니다. 자료 올리고 싶으면{" "}
            <a
              href="/dashboard/study"
              className="wght-560 text-[var(--color-apple-action)] hover:underline"
            >
              공부 페이지
            </a>
            로 가서 추가해 주세요.
          </p>
        </div>
      )}

      <AdditionalRequestField
        value={additionalRequest}
        onChange={setAdditionalRequest}
        placeholder="예: 실습에서 조명이 달라졌을 때 결과 편차가 커졌고, 그 원인을 발표에서 설명하고 싶어요."
      />

      <OutputChoice value={summary.outputMode} onChange={setOutputMode} kind="slides" />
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
              ? "PPTX와 대본 만들기"
              : "슬라이드 구성 만들기"}
        </PrimaryButton>
      </ActionRow>
    </>
  );
}

/**
 * 마지막 단계의 자유 입력 — "추가 요청 사항".
 * 모델은 위에서 받은 메타(주제·청중·평가 기준 등) 외에 학생이 마지막에 한 번 더 강조하고 싶은
 * 내용을 자유롭게 받는다. 비어도 됨.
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
        {
          label: "시간과 장수",
          value: `${summary.durationMin}분 · ${summary.slideCount ? `${summary.slideCount}장` : "추천 장수"}`,
        },
        {
          label: "청중과 목적",
          value: [summary.audience, summary.goal].filter(Boolean).join(" · "),
        },
        { label: "연결한 자료", value: `${summary.materialIds.size}개` },
        ...(summary.constraints.trim()
          ? [{ label: "발표 조건", value: summary.constraints.trim() }]
          : []),
      ]}
      file={summary.outputMode === "draft" ? "PPTX · 발표자 노트" : "PPTX 구성"}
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
        {topic} 발표 구조를 짜고 있어요
      </h2>
      <div className="mt-6 flex items-center gap-3">
        <Spinner />
        <span
          className="text-[13px] wght-450 text-[var(--color-apple-muted)]"
          style={{ letterSpacing: "-0.012em" }}
        >
          청중에 맞춰 슬라이드 흐름·스피커 노트·예상 질문까지. 40초~1분쯤 걸려요.
        </span>
      </div>
    </div>
  );
}

/* ─────────── Result ─────────── */

export function PresentationResultCard({
  output,
  topic,
  durationMin,
  audience,
  goal,
  onRestart,
  outputMode,
  draftKey,
  syncId,
  syncOwnerId,
  assignment,
}: {
  output: PresentationOutputT;
  topic: string;
  durationMin: number;
  audience: Audience;
  goal: Goal;
  onRestart?: () => void;
  outputMode?: OutputMode;
  draftKey?: string;
  syncId?: string;
  syncOwnerId?: string;
  assignment?: AssignmentEditor;
}) {
  const guide =
    outputMode === "outline" || (!outputMode && !output.outline.some((part) => part.draft));
  const totalSec = output.outline.reduce((a, s) => a + s.estimatedSec, 0);
  const rewrite = useRewriteInEditor(1);

  return (
    <div className="fade-up flex flex-col gap-6">
      <AiDraftNotice />
      {/* Hero */}
      <section className="rounded-[18px] bg-white p-7 sm:p-9">
        <p className="text-[12px] wght-560 text-[var(--color-apple-action)]">
          {guide ? "슬라이드 구성" : "발표 초안"} · {output.outline.length}장 ·{" "}
          {formatSec(totalSec)}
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
          {durationMin}분 · 청중 {audience} · 목적 {goal}
        </p>
        <div className="mt-6">
          <RewriteInOwnWordsButton onClick={rewrite.openEditor} />
        </div>
      </section>

      <ResultTabs
        label="발표 결과 보기"
        active={rewrite.tab}
        onActiveChange={rewrite.setTab}
        panels={[
          {
            label: "슬라이드 흐름",
            content: (
              <>
                {/* Outline */}
                <section className="rounded-[18px] bg-white p-7 sm:p-9">
                  <h3
                    className="text-[18px] wght-620 text-[var(--color-apple-ink)] sm:text-[20px]"
                    style={{ letterSpacing: "-0.012em" }}
                  >
                    슬라이드 흐름
                  </h3>
                  <ol className="mt-6 flex flex-col gap-7">
                    {output.outline.map((s) => (
                      <li key={s.slideNo} className="flex gap-4">
                        <span
                          className="w-9 shrink-0 text-[22px] wght-620 tabular-nums text-[var(--color-apple-hairline)]"
                          style={{ letterSpacing: "-0.024em" }}
                        >
                          {String(s.slideNo).padStart(2, "0")}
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
                              {formatSec(s.estimatedSec)}
                            </span>
                          </div>
                          <p className="mt-1 text-[12px] wght-560 text-[var(--color-apple-action)]">
                            {s.purpose}
                          </p>
                          <ul
                            className="mt-3 flex flex-col gap-1.5 text-[13.5px] leading-[1.55] wght-450 text-[var(--color-apple-ink)]"
                            style={{ letterSpacing: "-0.012em" }}
                          >
                            {keyedItems(s.structure).map(({ item: line, key: contentKey0 }) => (
                              <li key={contentKey0} className="flex gap-2">
                                <span className="mt-[10px] h-1 w-1 shrink-0 rounded-full bg-[var(--color-apple-muted)]" />
                                <span>{line}</span>
                              </li>
                            ))}
                          </ul>
                          <div className="mt-3 rounded-[8px] border-l-2 border-[var(--color-apple-action)] bg-[var(--color-apple-pearl)] px-3 py-2">
                            <p className="text-[10.5px] wght-700 text-[var(--color-apple-muted)]">
                              스피커 노트
                            </p>
                            <p
                              className="mt-0.5 text-[12.5px] wght-450 leading-[1.55] text-[var(--color-apple-ink)]"
                              style={{ letterSpacing: "-0.012em" }}
                            >
                              {s.speakerNote}
                            </p>
                          </div>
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
                  format="pptx"
                  label={guide ? "PPTX 구성 편집" : "발표 대본 편집"}
                  guide={guide}
                  draftKey={draftKey}
                  syncId={syncId}
                  syncOwnerId={syncOwnerId}
                  assignment={assignment}
                  parts={output.outline.map((part) => ({
                    id: part.slideNo,
                    heading: part.title,
                    text: part.draft,
                    references: part.references,
                    table: part.table,
                    points: part.structure,
                    rehearsalNote: part.speakerNote,
                    seconds: part.estimatedSec,
                  }))}
                />
              </div>
            ),
          },
          {
            label: "리허설",
            content: (
              <>
                <WizardReview checks={output.rubricChecks} notes={output.evidenceNotes} />
                {/* Q&A bank */}
                <section className="rounded-[18px] bg-white p-7 sm:p-9">
                  <h3
                    className="text-[18px] wght-620 text-[var(--color-apple-ink)] sm:text-[20px]"
                    style={{ letterSpacing: "-0.012em" }}
                  >
                    예상 질문
                  </h3>
                  <ul className="mt-5 flex flex-col gap-5">
                    {keyedItems(output.qaBank).map(({ item: q, key: contentKey1 }, i) => (
                      <li
                        key={contentKey1}
                        className="border-b border-[var(--color-apple-hairline-soft)] pb-5 last:border-0 last:pb-0"
                      >
                        <div className="flex items-baseline gap-2">
                          <span className="shrink-0 wght-620 tabular-nums text-[var(--color-apple-action)]">
                            Q{i + 1}
                          </span>
                          <h4
                            className="flex-1 text-[14px] wght-620 leading-[1.5] text-[var(--color-apple-ink)]"
                            style={{ letterSpacing: "-0.012em" }}
                          >
                            {q.question}
                          </h4>
                        </div>
                        <p className="mt-2 text-[11.5px] wght-560 text-[var(--color-apple-muted)]">
                          의도 · {q.intent}
                        </p>
                        <p
                          className="mt-2 text-[13px] wght-450 leading-[1.6] text-[var(--color-apple-ink)]"
                          style={{ letterSpacing: "-0.012em" }}
                        >
                          {q.answerHint}
                        </p>
                        <WizardReferences references={q.references} />
                      </li>
                    ))}
                  </ul>
                </section>

                {/* Delivery tips */}
                {output.deliveryTips && output.deliveryTips.length > 0 && (
                  <section className="rounded-[18px] bg-white p-7 sm:p-9">
                    <h3
                      className="text-[18px] wght-620 text-[var(--color-apple-ink)] sm:text-[20px]"
                      style={{ letterSpacing: "-0.012em" }}
                    >
                      발표 직전 팁
                    </h3>
                    <ul className="mt-4 flex flex-col gap-2.5">
                      {keyedItems(output.deliveryTips).map(({ item: t, key: contentKey2 }) => (
                        <li
                          key={contentKey2}
                          className="flex gap-2 text-[13.5px] wght-450 leading-[1.6] text-[var(--color-apple-ink)]"
                          style={{ letterSpacing: "-0.012em" }}
                        >
                          <span aria-hidden className="text-[var(--color-apple-action)]">
                            →
                          </span>
                          <span>{t}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </>
            ),
          },
        ]}
      />

      {/* Tail warning + 다시 */}
      <AiDraftNotice />
      <div className="flex flex-wrap items-center justify-end gap-3">
        {onRestart && <SecondaryButton onClick={onRestart}>요청 수정</SecondaryButton>}
        <RewriteInOwnWordsButton onClick={rewrite.openEditor} />
      </div>
    </div>
  );
}

/* ─────────── shared primitives ─────────── */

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

function formatSec(sec: number): string {
  if (sec < 60) return `${sec}초`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s === 0 ? `${m}분` : `${m}분 ${s}초`;
}
