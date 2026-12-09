"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useJob } from "@/lib/hooks/use-job";

type Phase = "upload" | "extracting" | "review" | "saving" | "done";

type Kind = "exam" | "assignment" | "presentation" | "class" | "etc";

interface ExtractedCourse {
  name: string;
  professor?: string | null;
  location?: string | null;
  schedule?: string[];
  termStart?: string | null;
  termEnd?: string | null;
}

interface ExtractedEvent {
  kind: Kind;
  title: string;
  notes?: string | null;
  startsAt: string;
  endsAt?: string | null;
  allDay: boolean;
  weightPercent?: number | null;
  confidence: number;
}

interface StartResponse {
  ok: true;
  materialId: string;
  jobId: string;
  status: "pending";
}

interface ExtractedResponse {
  materialId: string;
  courseId: string;
  course: ExtractedCourse;
  events: ExtractedEvent[];
  parser: string;
  pageCount?: number;
  usage: { costUsd: number };
}

interface ApiErr {
  ok: false;
  error: string;
}

const KIND_LABEL: Record<Kind, string> = {
  exam: "시험",
  assignment: "과제",
  presentation: "발표",
  class: "수업",
  etc: "기타",
};

const KIND_TONE: Record<Kind, string> = {
  exam: "var(--color-urgent)",
  assignment: "var(--color-apple-action)",
  presentation: "#a08bc4",
  class: "#7aa6d6",
  etc: "var(--color-apple-muted)",
};

export function SyllabusImportFlow() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("upload");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [extracted, setExtracted] = useState<ExtractedResponse | null>(null);
  const [editing, setEditing] = useState<ExtractedEvent[]>([]);
  const [savedCount, setSavedCount] = useState(0);
  const [skippedClassOverlap, setSkippedClassOverlap] = useState(0);
  const [skippedDuplicates, setSkippedDuplicates] = useState(0);
  const [savedCourseName, setSavedCourseName] = useState<string | null>(null);
  const [keepIds, setKeepIds] = useState<Set<number>>(new Set());
  const [jobId, setJobId] = useState<string | null>(null);
  const { job, error: jobPollError } = useJob(jobId);

  async function handleUpload() {
    if (!file) return;
    setPhase("extracting");
    setError(null);

    const form = new FormData();
    form.append("file", file);

    try {
      const res = await fetch("/api/syllabus", { method: "POST", body: form });
      const json = (await res.json()) as StartResponse | ApiErr;
      if (!res.ok || !json.ok) {
        setError(humanizeImportError(("error" in json && json.error) || "강의계획서 분석 실패"));
        setPhase("upload");
        return;
      }
      setExtracted(null);
      setEditing([]);
      setKeepIds(new Set());
      setJobId(json.jobId);
    } catch (e) {
      setError(humanizeImportError(e instanceof Error ? e.message : "네트워크 오류"));
      setPhase("upload");
    }
  }

  useEffect(() => {
    if (phase !== "extracting") return;
    if (jobPollError) {
      setError(humanizeImportError(jobPollError));
      setPhase("upload");
      return;
    }
    if (!job) return;
    if (job.status === "error") {
      setError(humanizeImportError(job.errorMessage ?? "강의계획서 분석 실패"));
      setPhase("upload");
      return;
    }
    if (job.status !== "done") return;

    const payload = (job.result as { extracted?: ExtractedResponse } | null)?.extracted;
    if (!payload) {
      setError("강의계획서 결과를 불러오지 못했어요");
      setPhase("upload");
      return;
    }
    setExtracted(payload);
    setEditing(payload.events);
    setKeepIds(new Set(payload.events.map((_, i) => i)));
    setPhase("review");
  }, [job, jobPollError, phase]);

  async function handleConfirm() {
    if (!extracted) return;

    const eventsToSave = editing.filter((_, i) => keepIds.has(i));

    // 빨간 confidence(<0.7) 일정이 선택돼 있으면 한 번 더 확인.
    // 시험·과제 날짜는 한 번 잘못 박히면 학생 신뢰가 깨진다.
    const lowConfidence = eventsToSave.filter((e) => e.confidence < 0.7);
    if (lowConfidence.length > 0) {
      const ok = window.confirm(
        `추정 신뢰도가 낮은 일정 ${lowConfidence.length}개가 포함됐어요.\n` +
          `강의계획서와 다를 수 있으니 한 번 더 확인했나요?\n\n` +
          lowConfidence
            .slice(0, 6)
            .map((e) => `  • ${e.title} (${e.startsAt})`)
            .join("\n") +
          (lowConfidence.length > 6 ? `\n  … 외 ${lowConfidence.length - 6}개` : "") +
          `\n\n계속 등록할까요?`,
      );
      if (!ok) return;
    }

    setPhase("saving");
    setError(null);
    try {
      const res = await fetch("/api/syllabus/confirm", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          courseId: extracted.courseId,
          sourceMaterialId: extracted.materialId,
          events: eventsToSave,
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        inserted?: number;
        skippedClassOverlap?: number;
        skippedDuplicates?: number;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setError(json.error ?? "일정 저장 실패");
        setPhase("review");
        return;
      }
      setSavedCount(json.inserted ?? eventsToSave.length);
      setSkippedClassOverlap(json.skippedClassOverlap ?? 0);
      setSkippedDuplicates(json.skippedDuplicates ?? 0);
      setSavedCourseName(extracted.course?.name ?? null);
      setPhase("done");
      // 자동 redirect 제거 — 사용자가 결과를 한 번 확인하고 본인이 이동.
      // 캘린더 prefetch만 (버튼 누르면 즉시 전환).
      router.prefetch("/dashboard/calendar");
    } catch (e) {
      setError(e instanceof Error ? e.message : "네트워크 오류");
      setPhase("review");
    }
  }

  function toggleKeep(idx: number) {
    setKeepIds((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  }

  function updateEvent(idx: number, patch: Partial<ExtractedEvent>) {
    setEditing((prev) => prev.map((e, i) => (i === idx ? { ...e, ...patch } : e)));
  }

  function alignEventsToCourseWeekday() {
    if (!extracted) return;
    setEditing((prev) => alignEventsToNearestCourseDay(prev, extracted.course, keepIds));
  }

  return (
    <>
      <ProgressBar phase={phase} />

      {error && <ErrorBanner message={error} />}

      {(phase === "upload" || phase === "extracting") && (
        <UploadCard
          file={file}
          setFile={setFile}
          extracting={phase === "extracting"}
          onSubmit={handleUpload}
        />
      )}

      {phase === "review" && extracted && (
        <ReviewSection
          extracted={extracted}
          editing={editing}
          keepIds={keepIds}
          onToggle={toggleKeep}
          onUpdate={updateEvent}
          onAlignCourseDay={alignEventsToCourseWeekday}
          onConfirm={handleConfirm}
        />
      )}

      {phase === "saving" && <SavingCard />}
      {phase === "done" && (
        <DoneCard
          insertedEvents={savedCount}
          skippedClassOverlap={skippedClassOverlap}
          skippedDuplicates={skippedDuplicates}
          courseName={savedCourseName}
          onGoCalendar={() => router.push("/dashboard/calendar")}
        />
      )}
    </>
  );
}

/* ─────────── 단계 표시 ─────────── */

function ProgressBar({ phase }: { phase: Phase }) {
  const steps = [
    { id: "upload", label: "파일 올리기" },
    { id: "review", label: "일정 검토" },
    { id: "done", label: "캘린더 등록" },
  ] as const;

  const currentIdx = phase === "upload" || phase === "extracting" ? 0 : phase === "review" ? 1 : 2;

  return (
    <div className="mt-10 fade-up fade-up-2 sm:mt-12">
      <ol className="flex items-center gap-3">
        {steps.map((s, idx) => {
          const active = idx === currentIdx;
          const done = idx < currentIdx;
          return (
            <li key={s.id} className="flex flex-1 items-center gap-2">
              <span
                className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] wght-700 tabular-nums transition-colors ${
                  active
                    ? "bg-[var(--color-apple-ink)] text-white"
                    : done
                      ? "bg-[var(--color-apple-action)] text-on-accent"
                      : "bg-white text-[var(--color-apple-muted)]"
                }`}
              >
                {done ? "✓" : idx + 1}
              </span>
              <span
                className={`text-[12.5px] wght-560 ${
                  active
                    ? "text-[var(--color-apple-ink)]"
                    : done
                      ? "text-[var(--color-apple-muted)]"
                      : "text-[var(--color-apple-muted)]"
                }`}
                style={{ letterSpacing: "-0.012em" }}
              >
                {s.label}
              </span>
              {idx !== steps.length - 1 && (
                <span
                  aria-hidden
                  className={`ml-1 h-px flex-1 ${
                    done ? "bg-[var(--color-apple-action)]" : "bg-[var(--color-apple-hairline)]"
                  }`}
                />
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/* ─────────── 1단계: 업로드 카드 ─────────── */

function UploadCard({
  file,
  setFile,
  extracting,
  onSubmit,
}: {
  file: File | null;
  setFile: (f: File | null) => void;
  extracting: boolean;
  onSubmit: () => void;
}) {
  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    const f = e.dataTransfer.files?.[0];
    if (f) setFile(f);
  }

  return (
    <section className="mt-10 fade-up fade-up-3 sm:mt-12">
      <div
        className="relative overflow-hidden rounded-[18px] bg-white p-7 sm:p-10"
        style={{
          backgroundImage:
            "radial-gradient(560px 220px at 0% 0%, rgba(0,113,227,0.05), transparent 70%), radial-gradient(420px 220px at 100% 100%, rgba(160,139,196,0.06), transparent 70%)",
        }}
      >
        <h2
          className="relative text-[20px] wght-620 text-[var(--color-apple-ink)] sm:text-[22px]"
          style={{ letterSpacing: "-0.012em" }}
        >
          강의계획서 파일을 올려주세요
        </h2>
        <p
          className="mt-3 text-[14px] leading-[1.6] wght-450 text-[var(--color-apple-muted)] sm:text-[15px]"
          style={{ letterSpacing: "-0.022em" }}
        >
          PDF, HWP, HWPX, DOCX, 이미지 다 받아요. 본문에서 시험·과제·발표 일정 후보를 정리해드려요.
          학기는 따로 입력할 필요 없어요.
        </p>

        <label
          onDragOver={(e) => e.preventDefault()}
          onDrop={onDrop}
          className="group relative mt-7 flex min-h-[180px] cursor-pointer flex-col items-center justify-center gap-3 overflow-hidden rounded-[14px] border border-dashed border-[var(--color-apple-hairline)] bg-[var(--color-apple-pearl)] px-6 py-10 transition-colors hover:border-[var(--color-apple-action)]"
        >
          {/* 호버 시 옅은 블루 글로우 — 중앙에서 퍼져나감 */}
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
            style={{
              background:
                "radial-gradient(360px 180px at 50% 50%, rgba(0,113,227,0.08), transparent 70%)",
            }}
          />
          <input
            type="file"
            accept=".pdf,.docx,.xlsx,.pptx,.txt,.md,.png,.jpg,.jpeg,.webp,.hwp,.hwpx"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="sr-only"
            disabled={extracting}
          />
          {file ? (
            <div className="relative flex flex-col items-center gap-1">
              <span
                className="text-[15px] wght-560 text-[var(--color-apple-ink)]"
                style={{ letterSpacing: "-0.012em" }}
              >
                {file.name}
              </span>
              <span className="text-[12px] wght-450 tabular-nums text-[var(--color-apple-muted)]">
                {formatSize(file.size)} · 다른 파일을 끌어다 놓으면 교체돼요
              </span>
            </div>
          ) : (
            <div className="relative flex flex-col items-center gap-1.5">
              <span
                className="text-[15px] wght-560 text-[var(--color-apple-ink)]"
                style={{ letterSpacing: "-0.012em" }}
              >
                여기에 끌어다 놓거나 클릭해서 선택
              </span>
              <span className="text-[12px] wght-450 text-[var(--color-apple-muted)]">
                PDF · HWP · DOCX · 이미지
              </span>
            </div>
          )}
        </label>

        <div className="mt-7 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onSubmit}
            disabled={!file || extracting}
            className="inline-flex h-[48px] items-center rounded-full bg-[var(--color-apple-action)] px-7 text-[15px] wght-560 text-on-accent transition-all hover:bg-[var(--color-apple-action-hover)] active:scale-[0.97] disabled:opacity-50"
            style={{ letterSpacing: "-0.012em" }}
          >
            {extracting ? "분석하고 있어요…" : "강의계획서 분석하기"}
            {!extracting && <span className="ml-1.5">→</span>}
          </button>

          {extracting && (
            <span className="text-[12.5px] wght-450 text-[var(--color-apple-muted)]">
              보통 15~40초 정도 걸려요
            </span>
          )}
        </div>
      </div>
    </section>
  );
}

/* ─────────── 2단계: 검토 ─────────── */

function ReviewSection({
  extracted,
  editing,
  keepIds,
  onToggle,
  onUpdate,
  onAlignCourseDay,
  onConfirm,
}: {
  extracted: ExtractedResponse;
  editing: ExtractedEvent[];
  keepIds: Set<number>;
  onToggle: (idx: number) => void;
  onUpdate: (idx: number, patch: Partial<ExtractedEvent>) => void;
  onAlignCourseDay: () => void;
  onConfirm: () => void;
}) {
  // "낮은 신뢰도만 보기" 토글 — 이벤트 많을 때 검수 부담을 줄임.
  // 모델이 모두 0.9+로 응답하면 의미 없는 필터지만, 그것 자체가 신호.
  const [onlyLow, setOnlyLow] = useState(false);

  // confidence 분포는 추출 전체 기준 — 사용자가 체크 풀어도 "모델이 뭘 잘못했는지"가 가려지지 않게.
  const confidenceValues = editing.map((e) => e.confidence);
  const dist = useMemo(
    () => ({
      high: confidenceValues.filter((v) => v >= 0.9).length,
      mid: confidenceValues.filter((v) => v >= 0.7 && v < 0.9).length,
      low: confidenceValues.filter((v) => v < 0.7).length,
    }),
    [confidenceValues],
  );
  const needsReview = dist.mid + dist.low;

  // 필터 적용 후의 editing — grouped 계산 input.
  // idx는 원본을 그대로 유지해야 onToggle/onUpdate가 동작하므로 (event, idx) 형태로 carry.
  const editingWithIdx = useMemo(
    () =>
      editing
        .map((event, idx) => ({ event, idx }))
        .filter(({ event }) => !(onlyLow && event.confidence >= 0.9)),
    [editing, onlyLow],
  );
  const grouped = useMemo(() => groupEventsByMonth(editingWithIdx), [editingWithIdx]);
  const weekdayMismatches = useMemo(
    () => findWeekdayMismatches(editing, extracted.course, keepIds),
    [editing, extracted.course, keepIds],
  );

  return (
    <div className="mt-10 fade-up fade-up-3 sm:mt-12">
      <CourseCard course={extracted.course} />

      <section className="mt-8">
        <div className="flex items-baseline justify-between gap-3">
          <h2
            className="text-[22px] wght-620 text-[var(--color-apple-ink)] sm:text-[24px]"
            style={{ letterSpacing: "-0.012em" }}
          >
            찾은 일정
          </h2>
          <span
            className="text-[12px] wght-450 tabular-nums text-[var(--color-apple-muted)]"
            style={{ letterSpacing: "-0.012em" }}
          >
            {keepIds.size}/{editing.length} 선택됨 · ${extracted.usage.costUsd.toFixed(4)}
          </span>
        </div>

        <p
          className="mt-3 text-[13.5px] leading-[1.6] wght-450 text-[var(--color-apple-muted)]"
          style={{ letterSpacing: "-0.022em" }}
        >
          잘못 잡힌 건 체크 풀고, 날짜·제목은 클릭해서 수정할 수 있어요.
        </p>

        {weekdayMismatches.length > 0 && (
          <div className="mt-5 rounded-[14px] border border-[var(--color-tint-assign-ink)]/15 bg-[var(--color-tint-assign)] px-5 py-4 sm:flex sm:items-center sm:justify-between sm:gap-4">
            <div>
              <p className="text-[13px] wght-700 text-[var(--color-tint-assign-ink)]">
                강의 요일과 다른 일정이 {weekdayMismatches.length}개 있어요.
              </p>
              <p className="mt-1 text-[12.5px] leading-[1.55] wght-450 text-[var(--color-tint-assign-ink)]/80">
                주차표를 읽을 때 학기 시작일로 밀린 후보일 수 있어요. 저장하기 전에 강의 요일로 맞출
                수 있습니다.
              </p>
            </div>
            <button
              type="button"
              onClick={onAlignCourseDay}
              className="mt-3 inline-flex h-9 shrink-0 items-center rounded-full bg-white px-4 text-[12.5px] wght-700 text-[var(--color-tint-assign-ink)] shadow-[0_1px_2px_rgba(0,0,0,0.05)] transition-transform active:scale-[0.98] sm:mt-0"
              style={{ letterSpacing: "-0.012em" }}
            >
              강의 요일로 맞추기
            </button>
          </div>
        )}

        {/* confidence 카운터·필터 — 6건 이상일 때만 표시(노이즈 방지) */}
        {editing.length >= 6 && (
          <div
            className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-full bg-white px-4 py-2.5 text-[12px] wght-450 text-[var(--color-apple-muted)]"
            style={{ letterSpacing: "-0.012em" }}
          >
            <div className="flex items-center gap-3">
              {dist.high > 0 && (
                <span className="inline-flex items-center gap-1.5 text-[var(--color-apple-success)]">
                  <span
                    aria-hidden
                    className="inline-block h-3 w-[2px] rounded-full bg-[var(--color-apple-success)]"
                  />
                  확실 {dist.high}
                </span>
              )}
              {dist.mid > 0 && (
                <span className="inline-flex items-center gap-1.5 text-[var(--color-apple-warn-ink)]">
                  <span
                    aria-hidden
                    className="inline-block h-3 w-[2px] rounded-full bg-[var(--color-apple-warn-ink)]"
                  />
                  확인 필요 {dist.mid}
                </span>
              )}
              {dist.low > 0 && (
                <span className="inline-flex items-center gap-1.5 text-[var(--color-urgent-strong)]">
                  <span
                    aria-hidden
                    className="inline-block h-3 w-[2px] rounded-full bg-[var(--color-urgent)]"
                  />
                  추정 {dist.low}
                </span>
              )}
            </div>
            {needsReview > 0 && (
              <button
                type="button"
                onClick={() => setOnlyLow((v) => !v)}
                aria-pressed={onlyLow}
                className={
                  onlyLow
                    ? "rounded-full bg-[var(--color-apple-ink)] px-3 py-1 text-[11.5px] wght-560 text-white"
                    : "rounded-full border border-[var(--color-apple-hairline)] bg-white px-3 py-1 text-[11.5px] wght-560 text-[var(--color-apple-ink)] transition-colors hover:bg-[var(--color-apple-pearl)]"
                }
              >
                {onlyLow ? "전체 보기" : `검수 필요만 (${needsReview})`}
              </button>
            )}
          </div>
        )}

        {editing.length === 0 ? (
          <EmptyEvents />
        ) : (
          <div className="mt-7 flex flex-col gap-8">
            {grouped.map(({ month, events }) => (
              <div key={month}>
                <p
                  className="text-[11px] wght-560 uppercase tracking-[0.06em] text-[var(--color-apple-muted)]"
                  style={{ letterSpacing: "0.06em" }}
                >
                  {month}
                </p>
                <ul className="mt-3 overflow-hidden rounded-[16px] bg-white">
                  {events.map(({ event, idx }, listIdx) => (
                    <li
                      key={idx}
                      className={
                        listIdx !== events.length - 1
                          ? "border-b border-[var(--color-apple-hairline-soft)]"
                          : ""
                      }
                    >
                      <EventRow
                        event={event}
                        kept={keepIds.has(idx)}
                        weekdayMismatch={getWeekdayMismatch(event, extracted.course)}
                        onToggle={() => onToggle(idx)}
                        onUpdate={(patch) => onUpdate(idx, patch)}
                        onAlignCourseDay={() => {
                          const aligned = alignSingleEventToNearestCourseDay(
                            event,
                            extracted.course,
                          );
                          if (aligned) onUpdate(idx, aligned);
                        }}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>

      <ActionFooter keepCount={keepIds.size} onConfirm={onConfirm} />
    </div>
  );
}

function CourseCard({ course }: { course: ExtractedCourse }) {
  const meta: { label: string; value: string }[] = [];
  if (course.professor) meta.push({ label: "교수", value: course.professor });
  if (course.location) meta.push({ label: "강의실", value: course.location });
  if (course.schedule && course.schedule.length > 0) {
    meta.push({ label: "강의시간", value: course.schedule.join(", ") });
  }
  if (course.termStart && course.termEnd) {
    meta.push({
      label: "학기",
      value: `${formatTermDate(course.termStart)} ~ ${formatTermDate(course.termEnd)}`,
    });
  }

  return (
    <section
      className="relative overflow-hidden rounded-[18px] bg-white p-7 sm:p-9"
      style={{
        backgroundImage:
          "radial-gradient(640px 260px at 100% 0%, rgba(122,166,214,0.10), transparent 70%), radial-gradient(420px 200px at 0% 100%, rgba(255,179,138,0.06), transparent 70%)",
      }}
    >
      <p className="relative text-[11px] wght-560 uppercase tracking-[0.06em] text-[var(--color-apple-muted)]">
        과목
      </p>
      <h3
        className="relative mt-2 text-[26px] wght-620 text-[var(--color-apple-ink)] sm:text-[30px]"
        style={{ letterSpacing: "-0.012em" }}
      >
        {course.name}.
      </h3>

      {meta.length > 0 && (
        <dl className="relative mt-6 grid gap-x-8 gap-y-3 sm:grid-cols-2">
          {meta.map((item) => (
            <div key={item.label} className="flex items-baseline gap-3">
              <dt className="w-16 shrink-0 text-[11px] wght-560 uppercase tracking-[0.06em] text-[var(--color-apple-muted)]">
                {item.label}
              </dt>
              <dd
                className="text-[13.5px] wght-450 text-[var(--color-apple-ink)]"
                style={{ letterSpacing: "-0.012em" }}
              >
                {item.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

function EventRow({
  event,
  kept,
  weekdayMismatch,
  onToggle,
  onUpdate,
  onAlignCourseDay,
}: {
  event: ExtractedEvent;
  kept: boolean;
  weekdayMismatch: WeekdayMismatch | null;
  onToggle: () => void;
  onUpdate: (patch: Partial<ExtractedEvent>) => void;
  onAlignCourseDay: () => void;
}) {
  return (
    <div
      // 모바일(<sm): date column 72→56px·left padding 5→4·gap 4→3로 줄여 본문 폭 확보 (360px 기준 +28px 본문).
      // sm+: 종전 4열 grid 유지.
      className={`grid grid-cols-[20px_56px_1fr_auto] items-baseline gap-x-3 gap-y-1.5 px-4 py-4 transition-colors sm:grid-cols-[24px_88px_1fr_auto] sm:gap-x-4 sm:px-7 sm:py-5 ${
        kept ? "bg-white" : "bg-[var(--color-apple-pearl)] opacity-60"
      }`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-label={kept ? "이 일정 빼기" : "이 일정 등록"}
        className={`mt-1 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border text-[11px] wght-700 transition-colors ${
          kept
            ? "border-[var(--color-apple-action)] bg-[var(--color-apple-action)] text-on-accent"
            : "border-[var(--color-apple-hairline)] bg-white text-transparent"
        }`}
      >
        ✓
      </button>

      <input
        type="date"
        value={isoToDate(event.startsAt)}
        onChange={(e) => onUpdate({ startsAt: dateToIso(e.target.value, event.startsAt) })}
        disabled={!kept}
        className="self-start text-[13px] wght-560 tabular-nums text-[var(--color-apple-ink)] outline-none disabled:cursor-default"
        style={{ letterSpacing: "-0.012em" }}
      />

      <div className="min-w-0 flex flex-col gap-1.5">
        <div className="flex flex-wrap items-baseline gap-2">
          <span
            className="text-[10.5px] wght-700 uppercase tracking-[0.06em]"
            style={{ color: KIND_TONE[event.kind] }}
          >
            {KIND_LABEL[event.kind]}
          </span>
          {event.weightPercent != null && (
            <span className="text-[10.5px] wght-450 tabular-nums text-[var(--color-apple-muted)]">
              비중 {event.weightPercent}%
            </span>
          )}
        </div>
        <input
          type="text"
          value={event.title}
          onChange={(e) => onUpdate({ title: e.target.value })}
          disabled={!kept}
          className="bg-transparent text-[14.5px] wght-560 text-[var(--color-apple-ink)] outline-none focus:bg-[var(--color-apple-pearl)] focus:px-2 focus:py-1 focus:rounded disabled:cursor-default"
          style={{ letterSpacing: "-0.012em" }}
        />
        {event.notes && (
          <p
            className="text-[12px] wght-450 leading-[1.5] text-[var(--color-apple-muted)]"
            style={{ letterSpacing: "-0.022em" }}
          >
            {event.notes}
          </p>
        )}
        {kept && weekdayMismatch && (
          <div className="mt-1.5 flex flex-wrap items-center gap-2 rounded-[10px] bg-[var(--color-tint-assign)] px-3 py-2">
            <span className="text-[11.5px] wght-560 text-[var(--color-tint-assign-ink)]">
              강의는 {weekdayMismatch.expected}요일인데, 이 일정은 {weekdayMismatch.actual}
              요일이에요.
            </span>
            <button
              type="button"
              onClick={onAlignCourseDay}
              className="rounded-full bg-white px-2.5 py-1 text-[11px] wght-700 text-[var(--color-tint-assign-ink)]"
            >
              맞추기
            </button>
          </div>
        )}
      </div>

      <div className="self-start">
        <ConfidenceBadge value={event.confidence} />
      </div>
    </div>
  );
}

function ConfidenceBadge({ value }: { value: number }) {
  const tone = value >= 0.8 ? "high" : value >= 0.5 ? "mid" : "low";
  const cls =
    tone === "high"
      ? "text-[var(--color-apple-success)]"
      : tone === "mid"
        ? "text-[var(--color-apple-muted)]"
        : "text-[var(--color-urgent-strong)]";
  const label = tone === "high" ? "확실" : tone === "mid" ? "확인 필요" : "추정";
  return (
    <span
      className={`inline-flex items-center gap-1 text-[10.5px] wght-560 uppercase tracking-[0.06em] ${cls}`}
      style={{ letterSpacing: "0.06em" }}
    >
      <span aria-hidden className="tabular-nums">
        {Math.round(value * 100)}%
      </span>
      <span className="hidden sm:inline">·</span>
      <span className="hidden sm:inline">{label}</span>
    </span>
  );
}

function EmptyEvents() {
  return (
    <div className="mt-7 rounded-[18px] bg-white px-7 py-12 text-center sm:py-16">
      <p
        className="text-[16px] wght-620 text-[var(--color-apple-ink)]"
        style={{ letterSpacing: "-0.012em" }}
      >
        본문에서 일정을 못 찾았어요
      </p>
      <p
        className="mt-2 text-[13px] wght-450 text-[var(--color-apple-muted)]"
        style={{ letterSpacing: "-0.022em" }}
      >
        다른 강의계획서를 올려주시거나, 캘린더에서 직접 추가해 주세요.
      </p>
    </div>
  );
}

function ActionFooter({ keepCount, onConfirm }: { keepCount: number; onConfirm: () => void }) {
  return (
    <div className="sticky bottom-4 mt-10 flex gap-3 sm:bottom-6">
      <Link
        href="/dashboard/calendar"
        className="inline-flex h-[48px] flex-1 items-center justify-center rounded-full bg-white px-6 text-[14px] wght-560 text-[var(--color-apple-ink)] transition-colors hover:bg-[var(--color-apple-pearl)]"
      >
        취소
      </Link>
      <button
        type="button"
        onClick={onConfirm}
        disabled={keepCount === 0}
        className="inline-flex h-[48px] flex-[2] items-center justify-center gap-1.5 rounded-full bg-accent px-6 text-[15px] wght-560 text-on-accent transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {keepCount === 0 ? "등록할 일정을 골라주세요" : `${keepCount}개 일정 등록`}
        {keepCount > 0 && <span>→</span>}
      </button>
    </div>
  );
}

/* ─────────── 보조 카드 ─────────── */

function ErrorBanner({ message }: { message: string }) {
  return (
    <div className="mt-6 fade-up rounded-[14px] bg-[var(--color-urgent-soft)] px-5 py-4 text-[13px] wght-560 text-[var(--color-urgent-strong)]">
      {message}
    </div>
  );
}

function SavingCard() {
  return (
    <div className="mt-10 rounded-[18px] bg-white p-10 text-center fade-up fade-up-3">
      <p
        className="text-[16px] wght-560 text-[var(--color-apple-ink)]"
        style={{ letterSpacing: "-0.012em" }}
      >
        일정을 캘린더에 박고 있어요…
      </p>
    </div>
  );
}

function DoneCard({
  insertedEvents,
  skippedClassOverlap,
  skippedDuplicates,
  courseName,
  onGoCalendar,
}: {
  insertedEvents: number;
  skippedClassOverlap: number;
  skippedDuplicates: number;
  courseName: string | null;
  onGoCalendar: () => void;
}) {
  const skippedTotal = skippedClassOverlap + skippedDuplicates;
  return (
    <div
      className="relative mt-10 overflow-hidden rounded-[18px] bg-white p-10 text-center fade-up fade-up-3 sm:p-14"
      style={{
        backgroundImage:
          "radial-gradient(640px 320px at 50% 0%, rgba(52,199,89,0.10), transparent 70%), radial-gradient(420px 220px at 100% 100%, rgba(122,166,214,0.06), transparent 70%)",
      }}
    >
      <span
        aria-hidden
        className="relative mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-[var(--color-apple-success)] text-[20px] wght-700 text-white"
      >
        ✓
      </span>
      <p
        className="relative mt-5 text-[20px] wght-620 text-[var(--color-apple-ink)] sm:text-[24px]"
        style={{ letterSpacing: "-0.012em" }}
      >
        등록 완료.
      </p>
      <p
        className="relative mt-2 text-[14px] wght-450 text-[var(--color-apple-muted)]"
        style={{ letterSpacing: "-0.022em" }}
      >
        {courseName ? `"${courseName}"` : "강의"}에 일정{" "}
        <span className="wght-620 tabular-nums text-[var(--color-apple-ink)]">
          {insertedEvents}
        </span>
        개를 캘린더에 넣었어요.
      </p>
      {skippedTotal > 0 && (
        <p
          className="relative mt-2 text-[12.5px] wght-560 text-[var(--color-apple-muted)]"
          style={{ letterSpacing: "-0.012em" }}
        >
          중복 정리로 {skippedTotal}개는 자동으로 제외했어요
          {skippedClassOverlap > 0 ? ` (수업 중복 ${skippedClassOverlap}개` : ""}
          {skippedClassOverlap > 0 && skippedDuplicates > 0 ? ", " : ""}
          {skippedDuplicates > 0 ? `유사 일정 ${skippedDuplicates}개` : ""}
          {skippedClassOverlap > 0 ? ")" : ""}.
        </p>
      )}

      <div className="relative mt-7 flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={onGoCalendar}
          className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--color-apple-action)] px-5 text-[13px] wght-620 text-on-accent transition-colors hover:bg-[var(--color-apple-action-hover)]"
          style={{ letterSpacing: "-0.012em" }}
        >
          캘린더에서 보기
          <span aria-hidden>→</span>
        </button>
        <Link
          href="/dashboard/calendar/import"
          className="inline-flex h-10 items-center rounded-full bg-white px-4 text-[13px] wght-560 text-[var(--color-apple-ink)] transition-colors hover:bg-[var(--color-apple-pearl)]"
          style={{ letterSpacing: "-0.012em" }}
        >
          다른 강의계획서 올리기
        </Link>
      </div>
    </div>
  );
}

/* ─────────── 헬퍼 ─────────── */

interface WeekdayMismatch {
  expected: string;
  actual: string;
}

function findWeekdayMismatches(
  events: ExtractedEvent[],
  course: ExtractedCourse,
  keepIds: Set<number>,
): Array<{ idx: number; mismatch: WeekdayMismatch }> {
  return events
    .map((event, idx) => ({
      idx,
      mismatch: keepIds.has(idx) ? getWeekdayMismatch(event, course) : null,
    }))
    .filter((item): item is { idx: number; mismatch: WeekdayMismatch } => item.mismatch !== null);
}

function getWeekdayMismatch(
  event: ExtractedEvent,
  course: ExtractedCourse,
): WeekdayMismatch | null {
  if (!shouldCheckAgainstCourseWeekday(event)) return null;
  const courseWeekdays = extractCourseWeekdayIndexes(course.schedule ?? []);
  if (courseWeekdays.length === 0) return null;
  const eventWeekday = weekdayIndexOfIso(event.startsAt);
  if (eventWeekday == null || courseWeekdays.includes(eventWeekday)) return null;
  return {
    expected: courseWeekdays.map((day) => WEEKDAY_KO[day]).join("/"),
    actual: WEEKDAY_KO[eventWeekday],
  };
}

function alignEventsToNearestCourseDay(
  events: ExtractedEvent[],
  course: ExtractedCourse,
  keepIds: Set<number>,
): ExtractedEvent[] {
  return events.map((event, idx) => {
    if (!keepIds.has(idx)) return event;
    const patch = alignSingleEventToNearestCourseDay(event, course);
    return patch ? { ...event, ...patch } : event;
  });
}

function alignSingleEventToNearestCourseDay(
  event: ExtractedEvent,
  course: ExtractedCourse,
): Partial<ExtractedEvent> | null {
  const courseWeekdays = extractCourseWeekdayIndexes(course.schedule ?? []);
  if (courseWeekdays.length === 0 || !shouldCheckAgainstCourseWeekday(event)) return null;
  const eventWeekday = weekdayIndexOfIso(event.startsAt);
  if (eventWeekday == null || courseWeekdays.includes(eventWeekday)) return null;
  const target = nearestWeekday(eventWeekday, courseWeekdays);
  const delta = nearestWeekdayDelta(eventWeekday, target);
  const startsAt = shiftIsoDatePart(event.startsAt, delta);
  if (!startsAt) return null;
  const endsAt = event.endsAt ? shiftIsoDatePart(event.endsAt, delta) : event.endsAt;
  const warning = `강의 요일(${WEEKDAY_KO[target]}) 기준으로 날짜를 맞췄어요.`;
  return {
    startsAt,
    endsAt,
    notes: event.notes?.trim() ? `${event.notes}\n${warning}` : warning,
    confidence: Math.max(event.confidence, 0.8),
  };
}

function shouldCheckAgainstCourseWeekday(event: ExtractedEvent): boolean {
  const text = `${event.title} ${event.notes ?? ""}`;
  if (/(제출|마감|LMS|입력|업로드|온라인|까지|deadline|due)/i.test(text)) return false;
  return (
    event.kind === "class" ||
    event.kind === "exam" ||
    event.kind === "presentation" ||
    /(시험|발표|퀴즈|워크북|Workbook|수업|Unit)/i.test(text)
  );
}

function extractCourseWeekdayIndexes(schedule: string[]): number[] {
  const out = new Set<number>();
  for (const item of schedule) {
    for (const [label, index] of Object.entries(WEEKDAY_TO_INDEX)) {
      const re = new RegExp(`(^|[^가-힣])${label}([^가-힣]|$)`);
      if (re.test(item)) out.add(index);
    }
  }
  return Array.from(out).sort((a, b) => a - b);
}

function weekdayIndexOfIso(iso: string): number | null {
  const dateKey = isoToKstDateKey(iso);
  if (!dateKey) return null;
  const [year, month, day] = dateKey.split("-").map(Number);
  if (!year || !month || !day) return null;
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function isoToKstDateKey(iso: string): string | null {
  if (!iso) return null;
  if (!iso.includes("T")) return /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : null;
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return null;
  const kst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  return `${kst.getUTCFullYear()}-${String(kst.getUTCMonth() + 1).padStart(2, "0")}-${String(kst.getUTCDate()).padStart(2, "0")}`;
}

function nearestWeekday(current: number, targets: number[]): number {
  return targets
    .map((target) => ({ target, distance: Math.abs(nearestWeekdayDelta(current, target)) }))
    .sort((a, b) => a.distance - b.distance)[0].target;
}

function nearestWeekdayDelta(current: number, target: number): number {
  let delta = target - current;
  if (delta > 3) delta -= 7;
  if (delta < -3) delta += 7;
  return delta;
}

function shiftIsoDatePart(iso: string, deltaDays: number): string | null {
  const dateKey = isoToKstDateKey(iso);
  if (!dateKey) return null;
  const shifted = shiftDateKey(dateKey, deltaDays);
  if (!iso.includes("T")) return shifted;
  return `${shifted}${iso.slice(10)}`;
}

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + deltaDays);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

const WEEKDAY_TO_INDEX: Record<string, number> = {
  일: 0,
  월: 1,
  화: 2,
  수: 3,
  목: 4,
  금: 5,
  토: 6,
};

const WEEKDAY_KO = ["일", "월", "화", "수", "목", "금", "토"] as const;

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function isoToDate(iso: string): string {
  return iso.slice(0, 10);
}

function dateToIso(date: string, original: string): string {
  if (original.includes("T")) {
    return `${date}${original.slice(10)}`;
  }
  return date;
}

function formatTermDate(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return iso;
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * 월별 그룹. (event, idx) 쌍을 받는다 — idx는 원본 editing 배열의 인덱스여야
 * onToggle/onUpdate가 정확히 동작한다. 필터(onlyLow) 적용 후 호출돼도 idx는 보존.
 */
function groupEventsByMonth(entries: { event: ExtractedEvent; idx: number }[]) {
  const map = new Map<string, { event: ExtractedEvent; idx: number }[]>();
  for (const entry of entries) {
    const d = new Date(entry.event.startsAt);
    const month = Number.isFinite(d.getTime())
      ? `${d.getFullYear()}년 ${d.getMonth() + 1}월`
      : "날짜 미상";
    const list = map.get(month) ?? [];
    list.push(entry);
    map.set(month, list);
  }
  // 월 정렬
  return Array.from(map.entries())
    .sort(([a], [b]) => (a > b ? 1 : -1))
    .map(([month, events]) => ({ month, events }));
}

function humanizeImportError(message: string): string {
  if (message.includes("AI 호출 실패") || message.includes("자료 처리 실패")) {
    return "강의계획서를 읽는 중 연결이 끊겼어요. 잠시 후 다시 시도하거나, 텍스트 선택이 되는 PDF/DOCX 파일로 올려주세요.";
  }
  if (message.includes("Too Large") || message.includes("413")) {
    return "파일이 너무 커서 한 번에 읽지 못했어요. 강의계획서만 따로 저장한 PDF/DOCX로 다시 올려주세요.";
  }
  if (message.includes("rate") || message.includes("429")) {
    return "요청이 잠깐 몰렸어요. 1분 뒤에 다시 시도해주세요.";
  }
  return message;
}
