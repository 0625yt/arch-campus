"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  academicTermLabel,
  COURSE_CREDIT_OPTIONS,
  SEMESTER_TERMS,
  type SemesterTerm,
} from "@/lib/academic";
import { clientErrorMessage } from "@/lib/client-error";
import { useJob } from "@/lib/hooks/use-job";
import { inferSemester } from "@/lib/semester";
import { isValidTimeRange } from "@/lib/timetable-validation";
import { ConfidenceBadge, countByConfidence } from "./confidence-badge";
import { TimetableReplaceDialog } from "./timetable-replace-dialog";

type Phase = "upload" | "extracting" | "review" | "saving" | "done";

type Weekday = "MON" | "TUE" | "WED" | "THU" | "FRI" | "SAT" | "SUN";

interface Slot {
  weekday: Weekday;
  startTime: string;
  endTime: string;
  startPeriod?: number | null;
  endPeriod?: number | null;
  location?: string | null;
}

interface Course {
  name: string;
  professor?: string | null;
  location?: string | null;
  slots: Slot[];
  credits?: number | null;
  /**
   * 시간표 추출 신뢰도 0~1. 모델이 안 채우면 schema default 0.7.
   * UI에서:
   *   - ≥0.9 → "확실" 초록 배지 (사용자 그냥 통과)
   *   - 0.7~0.9 → "확인 필요" 노란 배지
   *   - <0.7 → "추정" 빨간 배지 (저장 전 dialog 한 번 띄움)
   */
  confidence?: number;
}

interface StartResponse {
  ok: true;
  materialId: string;
  jobId: string;
  status: "pending";
}

interface ExtractedResponse {
  materialId: string | null;
  termYear: number | null;
  termLabel: string | null;
  courses: Course[];
  warnings?: Array<{
    code:
      | "invalid-time"
      | "deduplicated"
      | "merged-slots"
      | "missing-time"
      | "conflict"
      | "school-period-times";
    message: string;
    courseNames: string[];
  }>;
  parser: string;
  pageCount?: number;
  usage: { costUsd: number };
}

interface ApiErr {
  ok: false;
  error: string;
}

const WEEKDAY_KO: Record<Weekday, string> = {
  MON: "월",
  TUE: "화",
  WED: "수",
  THU: "목",
  FRI: "금",
  SAT: "토",
  SUN: "일",
};

const WEEKDAY_ORDER: Weekday[] = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];

export function TimetableImportFlow({
  defaultTerm,
}: {
  defaultTerm?: { year: number; term: SemesterTerm } | null;
}) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("upload");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [extracted, setExtracted] = useState<ExtractedResponse | null>(null);
  const [keepIds, setKeepIds] = useState<Set<number>>(new Set());
  const [jobId, setJobId] = useState<string | null>(null);
  const { job, error: jobPollError } = useJob(jobId);
  const [periodSchedule, setPeriodSchedule] = useState("");
  const [manual, setManual] = useState(false);
  const [manualTerm, setManualTerm] = useState(() => {
    const current = inferSemester();
    return defaultTerm ?? { year: current.year, term: current.term };
  });
  const [manualEntry, setManualEntry] = useState(0);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);

  function startManual() {
    setError(null);
    setManual(true);
    setExtracted({
      materialId: null,
      termYear: manualTerm.year,
      termLabel: academicTermLabel(manualTerm.year, manualTerm.term),
      courses: [],
      parser: "manual",
      usage: { costUsd: 0 },
    });
    setKeepIds(new Set());
    setPhase("review");
  }

  function saveManual(course: Partial<Course>) {
    if (!extracted) return;
    const index = editingIndex ?? extracted.courses.length;
    if (
      extracted.courses.some(
        (item, at) =>
          at !== index &&
          item.name.normalize("NFKC").replace(/\s/g, "").toLowerCase() ===
            course.name?.normalize("NFKC").replace(/\s/g, "").toLowerCase(),
      )
    ) {
      setError("같은 이름의 과목이 이미 있어요. 목록의 과목을 수정해서 수업 시간을 추가해 주세요.");
      return;
    }
    setError(null);
    const next = extracted.courses.slice();
    next[index] = { name: "", slots: [], ...course };
    setExtracted({ ...extracted, courses: next });
    setKeepIds((prev) => new Set([...prev, index]));
    setEditingIndex(null);
    setManualEntry((prev) => prev + 1);
  }

  async function handleUpload() {
    if (!file) return;
    setPhase("extracting");
    setError(null);

    const form = new FormData();
    form.append("file", file);
    form.append("periodSchedule", periodSchedule);
    setManual(false);

    try {
      const res = await fetch("/api/timetable", { method: "POST", body: form });
      const json = (await res.json()) as StartResponse | ApiErr;
      if (!res.ok || !json.ok) {
        setError(("error" in json && json.error) || "시간표 분석 실패");
        setPhase("upload");
        return;
      }
      setExtracted(null);
      setKeepIds(new Set());
      setJobId(json.jobId);
    } catch (e) {
      setError(clientErrorMessage(e, "연결이 잠깐 끊겼어요. 다시 시도해 주세요."));
      setPhase("upload");
    }
  }

  const [savedSummary, setSavedSummary] = useState<{
    courses: number;
    events: number;
  } | null>(null);

  useEffect(() => {
    if (phase !== "extracting") return;
    if (jobPollError) {
      setError(jobPollError);
      setPhase("upload");
      return;
    }
    if (!job) return;
    if (job.status === "error") {
      setError(job.errorMessage ?? "시간표 분석 실패");
      setPhase("upload");
      return;
    }
    if (job.status !== "done") return;

    const payload = (job.result as { extracted?: ExtractedResponse } | null)?.extracted;
    if (!payload) {
      setError("시간표 결과를 불러오지 못했어요");
      setPhase("upload");
      return;
    }
    setExtracted(
      defaultTerm
        ? {
            ...payload,
            termYear: defaultTerm.year,
            termLabel: academicTermLabel(defaultTerm.year, defaultTerm.term),
          }
        : payload,
    );
    setKeepIds(new Set(payload.courses.map((_, i) => i)));
    setPhase("review");
  }, [defaultTerm, job, jobPollError, phase]);

  // Replace preview: the registered courses this upload would take off the calendar.
  // Keeps the exact courses the preview was asked about, so the save matches what was shown.
  const [replaceCheck, setReplaceCheck] = useState<{
    removed: string[];
    courses: Course[];
  } | null>(null);
  const [checkingReplace, setCheckingReplace] = useState(false);

  async function handleConfirm() {
    if (!extracted || checkingReplace) return;

    const courses = extracted.courses.filter((_, i) => keepIds.has(i));

    if (
      courses.some((course) =>
        course.slots.some((slot) => !isValidTimeRange(slot.startTime, slot.endTime)),
      )
    ) {
      setError("시각이 비어 있는 수업은 수정 버튼에서 시작·종료 시간을 먼저 입력해 주세요.");
      return;
    }
    if (manual) {
      await saveCourses(courses);
      return;
    }

    // Name the courses that will leave the timetable before anything is replaced.
    setError(null);
    setCheckingReplace(true);
    try {
      const res = await fetch("/api/timetable/replace-preview", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          termYear: extracted.termYear,
          termLabel: extracted.termLabel,
          courseNames: courses.map((course) => course.name),
        }),
      });
      const json = (await res.json().catch(() => null)) as
        | { ok: true; removed: string[] }
        | { ok: false; error: string }
        | null;
      if (!res.ok || !json?.ok) {
        setError(
          (json && !json.ok && json.error) ||
            "지금 등록된 시간표를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.",
        );
        return;
      }
      setReplaceCheck({ removed: json.removed, courses });
    } catch {
      setError("연결이 끊겨 시간표를 확인하지 못했어요. 연결을 확인하고 다시 시도해 주세요.");
    } finally {
      setCheckingReplace(false);
    }
  }

  async function saveCourses(courses: Course[]) {
    if (!extracted) return;
    // 빨간 confidence(<0.7) 강의가 선택돼 있으면 한 번 더 확인.
    // 학생이 확실히 잘못 본 강의를 등록하면 일정·자료 매칭 다 꼬여서 신뢰 망함.
    // 노란(<0.9) 까지 dialog 띄우면 너무 잦아 피로 — 빨간만.
    const lowConfidence = courses.filter((c) => (c.confidence ?? 0.7) < 0.7);
    if (lowConfidence.length > 0) {
      const ok = window.confirm(
        `추정 신뢰도가 낮은 강의 ${lowConfidence.length}개가 포함됐어요.\n` +
          `학교 시간표와 다를 수 있으니 한 번 더 확인했나요?\n\n` +
          lowConfidence.map((c) => `  • ${c.name}`).join("\n") +
          `\n\n계속 등록할까요?`,
      );
      if (!ok) return;
    }

    setPhase("saving");
    setError(null);
    try {
      const res = await fetch("/api/timetable/confirm", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mode: manual ? "add" : "replace",
          sourceMaterialId: extracted.materialId,
          termYear: extracted.termYear,
          termLabel: extracted.termLabel,
          courses,
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        insertedCourses?: number;
        insertedEvents?: number;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setError(json.error ?? "강의 등록 실패");
        setPhase("review");
        return;
      }
      setSavedSummary({
        courses: json.insertedCourses ?? courses.length,
        events: json.insertedEvents ?? 0,
      });
      setPhase("done");
      // 일정 페이지로 보내서 사용자가 실제로 박힌 수업을 본다 (예전엔 study로 갔는데
      // "시간표가 안 들어갔다"는 인상을 줌). prefetch + replace로 뒤로가기 깔끔.
      router.prefetch("/dashboard/calendar");
    } catch (e) {
      setError(clientErrorMessage(e, "연결이 잠깐 끊겼어요. 다시 시도해 주세요."));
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

  /** 리뷰 단계에서 사용자가 강의 한 개의 일부 필드를 직접 고친다.
   *  AI 추출이 강의명·시간·교수·강의실 중 일부만 헛맞은 케이스 — 그것만 고치고 confirm.
   */
  function updateCourse(idx: number, patch: Partial<Course>) {
    setExtracted((prev) => {
      if (!prev) return prev;
      const next = { ...prev, courses: prev.courses.slice() };
      next.courses[idx] = { ...next.courses[idx], ...patch };
      return next;
    });
  }

  return (
    <>
      {error && <ErrorBanner message={error} />}

      {(phase === "upload" || phase === "extracting") && (
        <UploadCard
          file={file}
          setFile={setFile}
          extracting={phase === "extracting"}
          onSubmit={handleUpload}
          periodSchedule={periodSchedule}
          setPeriodSchedule={setPeriodSchedule}
          onManual={startManual}
        />
      )}

      {phase === "review" && manual && extracted && (
        <section
          aria-label="시간표 직접 입력"
          className="mt-8 space-y-4 rounded-[18px] bg-white p-5 sm:p-7"
        >
          <h2 className="text-xl wght-620">시간표 직접 입력</h2>
          <p>입력한 과목만 추가하거나 수정해요. 다른 과목은 그대로 유지됩니다.</p>
          <div className="flex flex-wrap gap-3">
            <label>
              연도{" "}
              <input
                type="number"
                min={2020}
                max={2099}
                value={manualTerm.year}
                onChange={(event) => {
                  const year = Number(event.target.value);
                  setManualTerm({ ...manualTerm, year });
                  setExtracted({
                    ...extracted,
                    termYear: year,
                    termLabel: academicTermLabel(year, manualTerm.term),
                  });
                }}
                className="rounded border px-2 py-1"
              />
            </label>
            <label>
              학기{" "}
              <select
                value={manualTerm.term}
                onChange={(event) => {
                  const term = event.target.value as SemesterTerm;
                  setManualTerm({ ...manualTerm, term });
                  setExtracted({
                    ...extracted,
                    termLabel: academicTermLabel(manualTerm.year, term),
                  });
                }}
                className="rounded border px-2 py-1"
              >
                {SEMESTER_TERMS.map((term) => (
                  <option key={term} value={term}>
                    {academicTermLabel(manualTerm.year, term)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {(extracted.courses.length < 24 || editingIndex !== null) && (
            <CourseEditCard
              key={manualEntry}
              course={
                editingIndex === null
                  ? {
                      name: "",
                      credits: null,
                      slots: [{ weekday: "MON", startTime: "", endTime: "" }],
                    }
                  : extracted.courses[editingIndex]
              }
              onCancel={() => {
                setEditingIndex(null);
                setManualEntry((prev) => prev + 1);
              }}
              onSave={saveManual}
              saveLabel={editingIndex === null ? "과목 담기" : "과목 수정 반영"}
            />
          )}
          {extracted.courses.length > 0 && (
            <ul aria-label="입력한 과목" className="space-y-2">
              {extracted.courses.map((course, index) => (
                <li
                  key={courseKey(course)}
                  className="flex flex-wrap items-center gap-3 rounded border p-2"
                >
                  <span className="flex-1">
                    {course.name} ·{" "}
                    {course.slots
                      .map(
                        (slot) => `${WEEKDAY_KO[slot.weekday]} ${slot.startTime}–${slot.endTime}`,
                      )
                      .join(", ")}
                  </span>
                  <button
                    type="button"
                    className="min-h-11 px-2"
                    onClick={() => {
                      setEditingIndex(index);
                      setManualEntry((prev) => prev + 1);
                    }}
                  >
                    수정
                  </button>
                  <button
                    type="button"
                    className="min-h-11 px-2"
                    onClick={() => {
                      const courses = extracted.courses.filter((_, i) => i !== index);
                      setExtracted({ ...extracted, courses });
                      setKeepIds(new Set(courses.map((_, i) => i)));
                      setEditingIndex(null);
                      setManualEntry((prev) => prev + 1);
                    }}
                  >
                    목록에서 빼기
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className="min-h-11 rounded-full border px-5"
              onClick={() => {
                setPhase("upload");
                setManual(false);
                setError(null);
              }}
            >
              파일로 가져오기
            </button>
            <button
              type="button"
              disabled={
                !extracted.courses.length ||
                manualTerm.year < 2020 ||
                manualTerm.year > 2099 ||
                !Number.isInteger(manualTerm.year)
              }
              className="min-h-11 rounded-full bg-accent px-5 text-on-accent disabled:opacity-40"
              onClick={handleConfirm}
            >
              {extracted.courses.length}개 과목 저장
            </button>
          </div>
        </section>
      )}

      {phase === "review" && extracted && !manual && (
        <ReviewSection
          extracted={extracted}
          keepIds={keepIds}
          onToggle={toggleKeep}
          onUpdateCourse={updateCourse}
          onConfirm={handleConfirm}
        />
      )}

      {phase === "saving" && (
        <div className="mt-10 rounded-[18px] bg-white p-10 text-center fade-up fade-up-3">
          <p
            className="text-[16px] wght-560 text-[var(--color-apple-ink)]"
            style={{ letterSpacing: "-0.012em" }}
          >
            강의를 등록하고 있어요…
          </p>
        </div>
      )}

      {phase === "done" && (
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
            강의 등록 완료.
          </p>
          {savedSummary && (
            <p
              className="relative mt-2 text-[13.5px] wght-450 tabular-nums text-[var(--color-apple-muted)]"
              style={{ letterSpacing: "-0.022em" }}
            >
              {savedSummary.courses}과목 · 매주 반복 일정{" "}
              <span className="wght-620 text-[var(--color-apple-ink)]">
                {savedSummary.events}개
              </span>{" "}
              자동 생성됨
            </p>
          )}
          <div className="relative mt-6 flex flex-wrap items-center justify-center gap-2">
            <Link
              href="/dashboard/calendar"
              className="inline-flex h-[44px] items-center rounded-full bg-[var(--color-apple-action)] px-6 text-[14px] wght-560 text-on-accent transition-all hover:bg-[var(--color-apple-action-hover)] active:scale-[0.97]"
              style={{ letterSpacing: "-0.012em" }}
            >
              캘린더에서 확인하기 →
            </Link>
            <Link
              href="/dashboard/study"
              className="inline-flex h-[44px] items-center rounded-full bg-[var(--color-apple-pearl)] px-5 text-[13px] wght-560 text-[var(--color-apple-ink)] transition-colors hover:bg-[var(--color-apple-hairline)]"
              style={{ letterSpacing: "-0.012em" }}
            >
              과목 폴더 보기
            </Link>
          </div>
        </div>
      )}

      <TimetableReplaceDialog
        removed={replaceCheck?.removed ?? null}
        onClose={() => setReplaceCheck(null)}
        onConfirm={async () => {
          const courses = replaceCheck?.courses ?? [];
          setReplaceCheck(null);
          await saveCourses(courses);
        }}
      />
    </>
  );
}

/* ─────────── 업로드 카드 ─────────── */

function UploadCard({
  file,
  setFile,
  extracting,
  onSubmit,
  periodSchedule,
  setPeriodSchedule,
  onManual,
}: {
  file: File | null;
  setFile: (f: File | null) => void;
  extracting: boolean;
  onSubmit: () => void;
  periodSchedule: string;
  setPeriodSchedule: (value: string) => void;
  onManual: () => void;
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
          학교 포털 시간표를 올려주세요
        </h2>
        <p
          className="relative mt-3 text-[14px] leading-[1.6] wght-450 text-[var(--color-apple-muted)] sm:text-[15px]"
          style={{ letterSpacing: "-0.022em" }}
        >
          한 학기에 듣는 강의가 한 번에 등록돼요. 요일·교시·강의실·교수까지 확인하고 넣을 수 있어요.
          시험·과제 일정은 강의계획서에서 따로 추가하실 수 있어요.
        </p>

        <label
          onDragOver={(e) => e.preventDefault()}
          onDrop={onDrop}
          className="group relative mt-7 flex min-h-[180px] cursor-pointer flex-col items-center justify-center gap-3 overflow-hidden rounded-[14px] border border-dashed border-[var(--color-apple-hairline)] bg-[var(--color-apple-pearl)] px-6 py-10 transition-colors hover:border-[var(--color-apple-action)]"
        >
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
            accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,.hwp,.hwpx"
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
                PDF · 사진 · Excel · HWP · DOCX
              </span>
            </div>
          )}
        </label>

        <label className="mt-5 block text-sm">
          교시 번호만 있는 시간표에 적용할 시각표
          <select
            value={periodSchedule}
            disabled={extracting}
            onChange={(event) => setPeriodSchedule(event.target.value)}
            className="ml-2 min-h-11 rounded border px-2"
          >
            <option value="">저장 전에 실제 시각 입력</option>
            <option value="syu">삼육대학교 (1교시 09:00–09:50)</option>
          </select>
        </label>
        <div className="mt-7 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onSubmit}
            disabled={!file || extracting}
            className="inline-flex h-[48px] items-center rounded-full bg-[var(--color-apple-action)] px-7 text-[15px] wght-560 text-on-accent transition-all hover:bg-[var(--color-apple-action-hover)] active:scale-[0.97] disabled:opacity-50"
            style={{ letterSpacing: "-0.012em" }}
          >
            {extracting ? "분석하고 있어요…" : "시간표 분석하기"}
            {!extracting && <span className="ml-1.5">→</span>}
          </button>
          {!extracting && (
            <button type="button" onClick={onManual} className="min-h-11 rounded-full border px-5">
              파일 없이 직접 입력
            </button>
          )}
          {extracting && (
            <span className="text-[12.5px] wght-450 text-[var(--color-apple-muted)]">
              보통 10~25초 정도 걸려요
            </span>
          )}
        </div>
      </div>
    </section>
  );
}

/* ─────────── 검토 ─────────── */

function ReviewSection({
  extracted,
  keepIds,
  onToggle,
  onUpdateCourse,
  onConfirm,
}: {
  extracted: ExtractedResponse;
  keepIds: Set<number>;
  onToggle: (idx: number) => void;
  onUpdateCourse: (idx: number, patch: Partial<Course>) => void;
  onConfirm: () => void;
}) {
  // "낮은 신뢰도만 보기" 토글 — 강의 많을 때 검수 부담을 줄임.
  // 모델이 모두 0.9+로 응답하면 의미 없는 필터지만, 그것 자체가 신호.
  const [onlyLow, setOnlyLow] = useState(false);

  // confidence 분포는 선택된 강의가 아니라 추출 전체 기준 — 사용자가 체크 풀어도
  // "모델이 뭘 잘못했는지"를 가리지 않게 한다.
  const confidenceValues = extracted.courses.map((c) => c.confidence ?? 0.7);
  const dist = countByConfidence(confidenceValues);
  const needsReview = dist.mid + dist.low;
  const warnings = extracted.warnings ?? [];
  return (
    <div className="mt-10 fade-up fade-up-3 sm:mt-12">
      {/* 학기 헤더 */}
      <section
        className="relative overflow-hidden rounded-[18px] bg-white p-7 sm:p-9"
        style={{
          backgroundImage:
            "radial-gradient(640px 260px at 100% 0%, rgba(122,166,214,0.10), transparent 70%), radial-gradient(420px 200px at 0% 100%, rgba(255,179,138,0.06), transparent 70%)",
        }}
      >
        <p className="relative text-[11px] wght-560 text-[var(--color-apple-muted)]">학기</p>
        <h3
          className="relative mt-2 text-[26px] wght-620 text-[var(--color-apple-ink)] sm:text-[30px]"
          style={{ letterSpacing: "-0.012em" }}
        >
          {extracted.termLabel ?? `${extracted.termYear ?? ""} 학기`}
        </h3>
        <p className="relative mt-2 text-[12.5px] wght-450 text-[var(--color-apple-muted)]">
          강의 {extracted.courses.length}개 추출됨
        </p>
      </section>

      {warnings.length > 0 && (
        <section
          aria-labelledby="timetable-review-warnings"
          className="mt-5 border-y border-[var(--color-apple-hairline)] py-5"
        >
          <h2
            id="timetable-review-warnings"
            className="text-[14px] wght-620 text-[var(--color-apple-ink)]"
          >
            저장 전 확인할 내용
          </h2>
          <ul className="mt-2 space-y-1.5 text-[12.5px] leading-[1.55] wght-450 text-[var(--color-apple-muted)]">
            {warnings.map((warning) => (
              <li key={`${warning.code}-${warning.message}`} className="flex gap-2">
                <span aria-hidden className="mt-[0.7em] h-1 w-1 shrink-0 rounded-full bg-current" />
                <span>{warning.message}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-8">
        <div className="flex items-baseline justify-between gap-3">
          <h2
            className="text-[22px] wght-620 text-[var(--color-apple-ink)] sm:text-[24px]"
            style={{ letterSpacing: "-0.012em" }}
          >
            추출된 강의
          </h2>
          <span className="text-[12px] wght-450 tabular-nums text-[var(--color-apple-muted)]">
            {keepIds.size}/{extracted.courses.length} 선택됨
          </span>
        </div>
        <p className="mt-3 text-[13.5px] leading-[1.6] wght-450 text-[var(--color-apple-muted)]">
          잘못 뽑힌 건 체크 풀고 등록할 것만 골라주세요.
        </p>

        {/* confidence 카운터 — 사용자가 어디부터 검수해야 할지 한눈에.
            강의 6개+면 의미 있고, 그 미만이면 정보 노이즈라 숨김 */}
        {extracted.courses.length >= 6 && (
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

        {extracted.courses.length === 0 ? (
          <div className="mt-7 rounded-[18px] bg-white px-7 py-12 text-center sm:py-16">
            <p
              className="text-[16px] wght-620 text-[var(--color-apple-ink)]"
              style={{ letterSpacing: "-0.012em" }}
            >
              본문에서 강의를 못 찾았어요
            </p>
            <p className="mt-2 text-[13px] wght-450 text-[var(--color-apple-muted)]">
              학교 포털에서 출력한 시간표 PDF·이미지가 맞나요? 다른 파일을 올려주세요.
            </p>
          </div>
        ) : (
          <ul className="mt-6 grid gap-3 sm:grid-cols-2">
            {extracted.courses.map((course, idx) => {
              // onlyLow 필터 — 확실(>=0.9)은 숨김. idx는 그대로 보존(onToggle 키와 일치).
              if (onlyLow && (course.confidence ?? 0.7) >= 0.9) return null;
              return (
                <li key={courseKey(course)}>
                  <CourseRow
                    course={course}
                    kept={keepIds.has(idx)}
                    onToggle={() => onToggle(idx)}
                    onUpdate={(patch) => onUpdateCourse(idx, patch)}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="sticky bottom-[calc(80px+env(safe-area-inset-bottom)+var(--jobs-dock-h,0px))] mt-10 flex gap-3 md:bottom-[calc(24px+var(--jobs-dock-h,0px))]">
        <Link
          href="/dashboard/calendar"
          className="inline-flex h-[48px] flex-1 items-center justify-center rounded-full bg-white px-6 text-[14px] wght-560 text-[var(--color-apple-ink)] transition-colors hover:bg-[var(--color-apple-pearl)]"
        >
          취소
        </Link>
        <button
          type="button"
          onClick={onConfirm}
          disabled={keepIds.size === 0}
          className="inline-flex h-[48px] flex-[2] items-center justify-center gap-1.5 rounded-full bg-accent px-6 text-[15px] wght-560 text-on-accent transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {keepIds.size === 0 ? "등록할 강의를 골라주세요" : `${keepIds.size}개 강의 등록`}
          {keepIds.size > 0 && <span>→</span>}
        </button>
      </div>
    </div>
  );
}

function CourseRow({
  course,
  kept,
  onToggle,
  onUpdate,
}: {
  course: Course;
  kept: boolean;
  onToggle: () => void;
  onUpdate: (patch: Partial<Course>) => void;
}) {
  const [editing, setEditing] = useState(false);
  const sortedSlots = [...course.slots].sort((a, b) => {
    const dayDiff = WEEKDAY_ORDER.indexOf(a.weekday) - WEEKDAY_ORDER.indexOf(b.weekday);
    if (dayDiff !== 0) return dayDiff;
    return a.startTime.localeCompare(b.startTime);
  });

  if (editing) {
    return (
      <CourseEditCard
        course={course}
        onCancel={() => setEditing(false)}
        onSave={(patch) => {
          onUpdate(patch);
          setEditing(false);
        }}
      />
    );
  }

  return (
    <div
      className={`relative flex w-full flex-col gap-3 rounded-[14px] border bg-white p-5 text-left transition-colors sm:p-6 ${
        kept
          ? "border-[var(--color-apple-action)]"
          : "border-[var(--color-apple-hairline)] opacity-60"
      }`}
    >
      {/* 카드 본체 클릭 = 체크 토글 */}
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={kept}
        aria-label={kept ? "선택 해제" : "선택"}
        className="absolute inset-0 rounded-[14px]"
      />

      <div className="relative flex items-start justify-between gap-3">
        <div className="flex flex-1 flex-col gap-1.5">
          <h3
            className="text-[16px] wght-620 text-[var(--color-apple-ink)] sm:text-[17px]"
            style={{ letterSpacing: "-0.012em" }}
          >
            {course.name}
          </h3>
          {/* confidence — 추출 신뢰도. 사용자가 어느 카드를 검수해야 하는지 한눈에 */}
          <ConfidenceBadge value={course.confidence ?? 0.7} />
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setEditing(true);
            }}
            aria-label="강의 정보 수정"
            className="z-10 inline-flex h-11 w-11 items-center justify-center rounded-full text-[var(--color-apple-muted)] transition-colors hover:bg-[var(--color-apple-pearl)] hover:text-[var(--color-apple-ink)]"
          >
            <Pencil aria-hidden size={16} strokeWidth={1.8} />
          </button>
          <span
            aria-hidden
            className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border text-[11px] wght-700 transition-colors ${
              kept
                ? "border-[var(--color-apple-action)] bg-[var(--color-apple-action)] text-on-accent"
                : "border-[var(--color-apple-hairline)] bg-white text-transparent"
            }`}
          >
            ✓
          </span>
        </div>
      </div>

      <ul className="relative flex flex-wrap gap-1.5">
        <li className="rounded-full bg-[color-mix(in_srgb,var(--color-apple-action)_10%,white)] px-2.5 py-1 text-[11.5px] wght-650 text-[var(--color-apple-action)]">
          {course.credits == null ? "학점 미확인 (신규 과목 기본 3)" : `${course.credits}학점`}
        </li>
        {sortedSlots.map((s) => (
          <li
            key={slotKey(s)}
            className="rounded-full bg-[var(--color-apple-pearl)] px-2.5 py-1 text-[11.5px] wght-560 tabular-nums text-[var(--color-apple-ink)]"
            style={{ letterSpacing: "-0.012em" }}
          >
            {WEEKDAY_KO[s.weekday]}{" "}
            {s.startTime
              ? `${s.startTime}–${s.endTime}`
              : `${s.startPeriod}${s.endPeriod !== s.startPeriod ? `–${s.endPeriod}` : ""}교시 · 시각 입력 필요`}
            {s.location ? ` · ${s.location}` : ""}
          </li>
        ))}
        {sortedSlots.length === 0 && (
          <li className="text-[11.5px] wght-450 text-[var(--color-apple-muted)]">
            강의시간 미배정
          </li>
        )}
      </ul>

      {(course.professor || course.location) && (
        <div className="relative flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[12px] wght-450 text-[var(--color-apple-muted)]">
          {course.professor && <span>{course.professor}</span>}
          {course.professor && course.location && (
            <span className="text-[var(--color-apple-hairline)]">·</span>
          )}
          {course.location && <span>{course.location}</span>}
        </div>
      )}
    </div>
  );
}

/**
 * 인라인 강의 수정 카드. 슬롯(요일·시간)도 같이 편집 가능.
 * 시간은 "HH:MM" 24시간 — Course 스키마와 동일.
 */
function CourseEditCard({
  course,
  onSave,
  onCancel,
  saveLabel = "반영",
}: {
  course: Course;
  onSave: (patch: Partial<Course>) => void;
  onCancel: () => void;
  saveLabel?: string;
}) {
  const [name, setName] = useState(course.name);
  const [professor, setProfessor] = useState(course.professor ?? "");
  const [location, setLocation] = useState(course.location ?? "");
  const [credits, setCredits] = useState(String(course.credits ?? ""));
  const [slots, setSlots] = useState(() =>
    course.slots.map((slot) => ({ ...slot, editorId: crypto.randomUUID() })),
  );
  const [formError, setFormError] = useState<string | null>(null);

  function updateSlot(idx: number, patch: Partial<Course["slots"][number]>) {
    setSlots((prev) => {
      const next = prev.slice();
      next[idx] = { ...next[idx], ...patch };
      return next;
    });
  }
  function removeSlot(idx: number) {
    setSlots((prev) => prev.filter((_, i) => i !== idx));
  }
  function addSlot() {
    setSlots((prev) => [
      ...prev,
      { editorId: crypto.randomUUID(), weekday: "MON", startTime: "", endTime: "" },
    ]);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setFormError("과목명을 입력해 주세요.");
      return;
    }
    if (slots.length === 0) {
      setFormError("수업 시간을 하나 이상 추가해주세요.");
      return;
    }
    if (slots.some((slot) => !isValidTimeRange(slot.startTime, slot.endTime))) {
      setFormError("종료 시간은 시작 시간보다 늦어야 해요.");
      return;
    }
    setFormError(null);
    const patch: Partial<Course> = {
      name: name.trim(),
      professor: professor.trim() || null,
      location: location.trim() || null,
      credits: credits === "" ? null : Number(credits),
      slots: slots.map(({ editorId: _editorId, ...slot }) => slot),
    };
    onSave(patch);
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex w-full flex-col gap-3 rounded-[14px] border border-[var(--color-apple-action)] bg-white p-5 sm:p-6"
    >
      <input
        type="text"
        aria-label="과목명"
        placeholder="과목명 (예: 자료구조)"
        value={name}
        onChange={(e) => setName(e.target.value)}
        required
        maxLength={80}
        className="w-full rounded-[8px] border border-[var(--color-apple-hairline)] bg-white px-3 py-2 text-[15px] wght-620 text-[var(--color-apple-ink)] focus:border-[var(--color-apple-action)] focus:outline-none"
      />

      <ul className="flex flex-col gap-1.5">
        {slots.map((s, i) => (
          <li key={s.editorId} className="flex min-w-0 flex-wrap items-center gap-1.5">
            <select
              aria-label={`수업 ${i + 1} 요일`}
              value={s.weekday}
              onChange={(e) =>
                updateSlot(i, { weekday: e.target.value as Course["slots"][number]["weekday"] })
              }
              className="rounded-[8px] border border-[var(--color-apple-hairline)] bg-white px-2 py-1.5 text-[12px] wght-560 text-[var(--color-apple-ink)] focus:border-[var(--color-apple-action)] focus:outline-none"
            >
              {(["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"] as const).map((w) => (
                <option key={w} value={w}>
                  {WEEKDAY_KO[w]}
                </option>
              ))}
            </select>
            <input
              type="time"
              aria-label={`수업 ${i + 1} 시작 시간`}
              value={s.startTime}
              onChange={(e) => updateSlot(i, { startTime: e.target.value })}
              className="rounded-[8px] border border-[var(--color-apple-hairline)] bg-white px-2 py-1.5 text-[12px] tabular-nums text-[var(--color-apple-ink)] focus:border-[var(--color-apple-action)] focus:outline-none"
            />
            <span className="text-[12px] text-[var(--color-apple-muted)]">–</span>
            <input
              type="time"
              aria-label={`수업 ${i + 1} 종료 시간`}
              value={s.endTime}
              onChange={(e) => updateSlot(i, { endTime: e.target.value })}
              className="rounded-[8px] border border-[var(--color-apple-hairline)] bg-white px-2 py-1.5 text-[12px] tabular-nums text-[var(--color-apple-ink)] focus:border-[var(--color-apple-action)] focus:outline-none"
            />
            <input
              aria-label="이 수업의 강의실"
              placeholder="수업별 강의실"
              value={s.location ?? ""}
              onChange={(e) => updateSlot(i, { location: e.target.value || null })}
              maxLength={120}
              className="min-w-0 flex-1 rounded-[8px] border border-[var(--color-apple-hairline)] px-2 py-1.5 text-[12px]"
            />
            <button
              type="button"
              onClick={() => removeSlot(i)}
              aria-label="이 시간 삭제"
              className="ml-auto inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--color-apple-muted)] hover:bg-[var(--color-apple-pearl)] hover:text-[var(--color-urgent-strong)]"
            >
              <Trash2 aria-hidden size={16} strokeWidth={1.8} />
            </button>
          </li>
        ))}
        <button
          type="button"
          onClick={addSlot}
          disabled={slots.length >= 14}
          className="inline-flex min-h-11 self-start items-center gap-1.5 rounded-full border border-dashed border-[var(--color-apple-hairline)] px-3 text-[11.5px] wght-560 text-[var(--color-apple-muted)] hover:border-[var(--color-apple-action)] hover:text-[var(--color-apple-action)]"
        >
          <Plus aria-hidden size={15} strokeWidth={1.8} />
          시간 추가
        </button>
      </ul>

      {formError && (
        <p role="alert" className="text-[12px] wght-560 text-[var(--color-urgent-strong)]">
          {formError}
        </p>
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <input
          type="text"
          value={professor}
          onChange={(e) => setProfessor(e.target.value)}
          placeholder="교수"
          maxLength={60}
          className="w-full rounded-[8px] border border-[var(--color-apple-hairline)] bg-white px-3 py-2 text-[12.5px] wght-450 text-[var(--color-apple-ink)] focus:border-[var(--color-apple-action)] focus:outline-none"
        />
        <input
          type="text"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          placeholder="강의실"
          maxLength={120}
          className="w-full rounded-[8px] border border-[var(--color-apple-hairline)] bg-white px-3 py-2 text-[12.5px] wght-450 text-[var(--color-apple-ink)] focus:border-[var(--color-apple-action)] focus:outline-none"
        />
        <label className="relative">
          <span className="sr-only">이수학점</span>
          <select
            value={credits}
            onChange={(e) => setCredits(e.target.value)}
            className="h-full min-h-10 w-full appearance-none rounded-[8px] border border-[var(--color-apple-hairline)] bg-white px-3 py-2 text-[12.5px] wght-560 text-[var(--color-apple-ink)] focus:border-[var(--color-apple-action)] focus:outline-none"
          >
            <option value="">학점 미확인</option>
            {COURSE_CREDIT_OPTIONS.map((value) => (
              <option key={value} value={value}>
                {value}학점
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex justify-end gap-2 border-t border-[var(--color-apple-hairline)] pt-3">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-[8px] px-3 py-1.5 text-[12px] wght-560 text-[var(--color-apple-muted)] hover:bg-[var(--color-apple-pearl)] hover:text-[var(--color-apple-ink)]"
        >
          취소
        </button>
        <button
          type="submit"
          className="rounded-full bg-accent px-3 py-1.5 text-[12px] wght-620 text-on-accent hover:opacity-90"
        >
          {saveLabel}
        </button>
      </div>
    </form>
  );
}

function ErrorBanner({ message }: { message: string }) {
  return (
    <div className="mt-6 fade-up rounded-[14px] bg-[var(--color-urgent-soft)] px-5 py-4 text-[13px] wght-560 text-[var(--color-urgent-strong)]">
      {message}
    </div>
  );
}

function courseKey(course: Course): string {
  return [
    course.name,
    course.professor ?? "",
    course.location ?? "",
    String(course.credits ?? ""),
    course.slots.map(slotKey).sort().join("|"),
  ].join("::");
}

function slotKey(slot: Course["slots"][number]): string {
  return `${slot.weekday}-${slot.startTime}-${slot.endTime}-${slot.startPeriod ?? ""}-${slot.endPeriod ?? ""}-${slot.location ?? ""}`;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}
