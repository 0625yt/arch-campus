"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import plain from "@/components/plain.module.css";
import form from "@/components/tool-form.module.css";
import {
  academicTermLabel,
  COURSE_CREDIT_OPTIONS,
  COURSE_GRADES,
  type CourseGrade,
} from "@/lib/academic";
import { clientErrorMessage } from "@/lib/client-error";
import type { CourseListItem } from "@/lib/data/materials";
import { useDialogFocus } from "@/lib/hooks/use-dialog-focus";
import {
  formatScheduleString,
  parseScheduleString,
  type Weekday,
  weekdayKoShort,
} from "@/lib/timetable-grid";

/**
 * Dashboard에서 강의 칸 클릭 시 우측에서 spring up되는 시트.
 *
 * 페이지 이동 없이 강의 메타·시간표·자료 카운트를 보여주고,
 * "자료 보기·새 자료 올리기"로 study 페이지·업로드 흐름으로 진입.
 *
 * 인라인 편집 (사용자 요청 2026-05-30):
 *  - "수정" 버튼 → 강의명·강의실·시간 slots 인라인 input
 *  - 저장 → PATCH /api/courses/[id], 성공 시 router.refresh()로 대시보드+캘린더 동시 갱신
 *  - 캐시 무효화는 API 안에서 revalidatePath 처리 (study + dashboard + calendar)
 */
export function CourseSheet({
  course,
  onClose,
}: {
  course: CourseListItem | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const sheetRef = useRef<HTMLElement>(null);
  useDialogFocus(sheetRef, course !== null);

  useEffect(() => {
    if (!course) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !editing) onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [course, onClose, editing]);

  useEffect(() => {
    if (!course) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [course]);

  // 새 course 열릴 때 편집 모드 reset
  useEffect(() => {
    if (course) setEditing(false);
  }, [course]);

  if (!course) return null;

  const slots = (course.schedule ?? [])
    .map(parseScheduleString)
    .filter((s): s is NonNullable<typeof s> => s !== null);

  const courseHref = `/dashboard/study/${course.id}`;

  return (
    <>
      <button
        type="button"
        aria-label="닫기"
        onClick={editing ? undefined : onClose}
        className="backdrop-in fixed inset-0 z-40 bg-black/30 dark-dim backdrop-blur-[6px]"
      />
      <aside
        ref={sheetRef}
        tabIndex={-1}
        className="sheet-up outline-none fixed z-50 flex flex-col bg-white inset-x-0 bottom-0 max-h-[88dvh] rounded-t-[24px] md:inset-y-0 md:right-0 md:left-auto md:max-h-none md:w-[440px] md:rounded-none md:rounded-l-[24px]"
        role="dialog"
        aria-label={`${course.name} 상세`}
      >
        <div className="flex justify-center pt-3 md:hidden">
          <span aria-hidden className="h-1 w-10 rounded-full bg-[var(--color-apple-hairline)]" />
        </div>

        <header className="flex items-start justify-between gap-3 px-7 pt-7 pb-5">
          <div className="min-w-0 flex-1 sheet-item-in">
            <p className="text-[15px] wght-700 text-[var(--color-apple-muted)]">강의</p>
            <h2 className="mt-2 text-[24px] leading-[1.18] wght-700 text-[var(--color-apple-ink)]">
              {course.name}
            </h2>
            {course.professor && (
              <p className="mt-1 text-[16px] wght-450 text-[var(--color-apple-muted)]">
                {course.professor}
              </p>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {!editing && (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className={plain.main}
                aria-label="강의 수정"
              >
                <PencilIcon />
                수정
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="spring-press flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-group text-[var(--color-apple-muted)] transition-colors hover:bg-[var(--color-apple-hairline)] hover:text-[var(--color-apple-ink)]"
              aria-label="닫기"
            >
              <CloseIcon />
            </button>
          </div>
        </header>

        <div className="sheet-stagger flex flex-1 flex-col gap-6 overflow-y-auto px-7 pb-10">
          {editing ? (
            <EditForm
              course={course}
              initialSlots={slots.map((s) => ({
                weekday: s.weekday,
                start: s.startLabel,
                end: s.endLabel,
                location: s.location,
              }))}
              onCancel={() => setEditing(false)}
              onSaved={() => {
                setEditing(false);
                router.refresh();
                onClose();
              }}
            />
          ) : (
            <>
              {slots.length > 0 && (
                <section className="sheet-item-in">
                  <SectionLabel>강의 시간</SectionLabel>
                  <ul className="mt-3 flex flex-col gap-1.5">
                    {slots.map((s) => (
                      <li
                        key={`${s.weekday}-${s.startMinute}-${s.endMinute}`}
                        className="flex items-baseline justify-between rounded-[16px] bg-group px-4 py-2.5"
                      >
                        <span className="text-[16px] wght-560 text-[var(--color-apple-ink)]">
                          {weekdayKoShort(s.weekday)}요일
                        </span>
                        <span className="text-[16px] wght-450 tabular-nums text-[var(--color-apple-muted)]">
                          {s.startLabel} – {s.endLabel}
                          {s.location ? `, ${s.location}` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {course.location && (
                <section className="sheet-item-in">
                  <SectionLabel>강의실</SectionLabel>
                  <p className="mt-2 text-[16px] wght-560 text-[var(--color-apple-ink)]">
                    {course.location}
                  </p>
                </section>
              )}

              {course.category === "semester" && (
                <section className="sheet-item-in">
                  <SectionLabel>학기와 성적</SectionLabel>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <CourseMetric
                      label="학기"
                      value={
                        course.semesterYear && course.semesterTerm
                          ? academicTermLabel(course.semesterYear, course.semesterTerm).replace(
                              "년 ",
                              "\n",
                            )
                          : "미입력"
                      }
                    />
                    <CourseMetric
                      label="학점"
                      value={course.credits !== null ? `${course.credits}` : "—"}
                    />
                    <CourseMetric label="등급" value={course.grade ?? "미입력"} />
                  </div>
                  <Link
                    href={`/dashboard/grades${course.semesterYear && course.semesterTerm ? `?term=${course.semesterYear}-${course.semesterTerm}` : ""}`}
                    onClick={onClose}
                    className="mt-3 inline-flex min-h-10 items-center text-[15px] wght-620 text-[var(--color-apple-action)] hover:underline"
                  >
                    성적표에서 한번에 관리하기 ›
                  </Link>
                </section>
              )}

              <section className="sheet-item-in">
                <SectionLabel>자료</SectionLabel>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-[36px] leading-none wght-700 tabular-nums text-[var(--color-apple-ink)]">
                    {course.materialCount}
                  </span>
                  <span className="text-[16px] wght-450 text-[var(--color-apple-muted)]">
                    개 등록됨
                  </span>
                </div>
                <p className="mt-2 text-[15px] wght-450 leading-[1.5] text-[var(--color-apple-muted)]">
                  {course.materialCount === 0
                    ? "자료 없음. 강의자료를 올리면 요약해 드려요."
                    : "과목에 들어가면 요약과 문제, 틀린 문제를 볼 수 있어요."}
                </p>
              </section>

              <div className="sheet-item-in mt-auto flex flex-col gap-2 pt-2 sm:flex-row">
                <Link
                  href={courseHref}
                  onClick={onClose}
                  className={`${plain.main} min-w-0 flex-1`}
                >
                  강의로 들어가기
                  <span aria-hidden>›</span>
                </Link>
                <Link
                  href={`/dashboard/study/${course.id}#upload-zone`}
                  onClick={onClose}
                  className={`${plain.button} min-w-0 flex-1`}
                >
                  자료 올리기
                </Link>
              </div>
            </>
          )}
        </div>
      </aside>
    </>
  );
}

/* ─────────────────────────── Edit Form ─────────────────────────── */

interface SlotDraft {
  location?: string;
  weekday: Weekday;
  start: string; // "HH:MM"
  end: string;
}

const WEEKDAYS_KO: Record<Weekday, string> = {
  MON: "월",
  TUE: "화",
  WED: "수",
  THU: "목",
  FRI: "금",
  SAT: "토",
  SUN: "일",
};

const TIME_RE = /^([0-1]?\d|2[0-3]):([0-5]\d)$/;

function EditForm({
  course,
  initialSlots,
  onCancel,
  onSaved,
}: {
  course: CourseListItem;
  initialSlots: SlotDraft[];
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(course.name);
  const [professor, setProfessor] = useState(course.professor ?? "");
  const [location, setLocation] = useState(course.location ?? "");
  const [credits, setCredits] = useState(String(course.credits ?? 3));
  const [grade, setGrade] = useState<CourseGrade | "">(course.grade ?? "");
  const [slots, setSlots] = useState<(SlotDraft & { id: string })[]>(() =>
    (initialSlots.length > 0
      ? initialSlots
      : [{ weekday: "MON" as const, start: "09:00", end: "10:50" }]
    ).map((slot) => ({ ...slot, id: crypto.randomUUID() })),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const updateSlot = (idx: number, patch: Partial<SlotDraft>) => {
    setSlots((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };
  const removeSlot = (idx: number) => {
    setSlots((prev) => prev.filter((_, i) => i !== idx));
  };
  const addSlot = () => {
    setSlots((prev) => [
      ...prev,
      { id: crypto.randomUUID(), weekday: "MON", start: "09:00", end: "10:50" },
    ]);
  };

  const save = async () => {
    setError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("강의명을 비울 수 없어요");
      return;
    }

    for (const s of slots) {
      if (!TIME_RE.test(s.start) || !TIME_RE.test(s.end)) {
        setError("시간은 HH:MM 형식이어야 해요 (예: 09:00)");
        return;
      }
      if (timeToMin(s.start) >= timeToMin(s.end)) {
        setError("끝 시간이 시작 시간보다 빨라요");
        return;
      }
    }

    const schedule = slots.map((s) =>
      formatScheduleString(WEEKDAYS_KO[s.weekday], s.start, s.end, s.location),
    );

    setBusy(true);
    try {
      const res = await fetch(`/api/courses/${course.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: trimmedName !== course.name ? trimmedName : undefined,
          professor:
            professor.trim() !== (course.professor ?? "") ? professor.trim() || null : undefined,
          location:
            location.trim() !== (course.location ?? "") ? location.trim() || null : undefined,
          credits:
            course.category === "semester" && Number(credits) !== course.credits
              ? Number(credits)
              : undefined,
          grade:
            course.category === "semester" && (grade || null) !== course.grade
              ? grade || null
              : undefined,
          schedule,
        }),
      });
      const json = (await res.json()) as { ok: boolean; error?: string };
      if (!json.ok) {
        setError(json.error ?? "저장에 실패했어요");
        return;
      }
      onSaved();
    } catch (e) {
      setError(clientErrorMessage(e, "연결이 잠깐 끊겼어요. 다시 시도해 주세요."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sheet-item-in flex flex-col gap-5">
      <Field label="강의명">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={`${form.field} w-full`}
          maxLength={80}
        />
      </Field>

      <Field label="교수명 (선택)">
        <input
          type="text"
          value={professor}
          onChange={(e) => setProfessor(e.target.value)}
          placeholder="예: 김지훈"
          className={`${form.field} w-full`}
          maxLength={60}
        />
      </Field>

      <Field label="강의실 (선택)">
        <input
          type="text"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          placeholder="예: 백마관 201"
          className={`${form.field} w-full`}
          maxLength={120}
        />
      </Field>

      {course.category === "semester" && (
        <div>
          <SectionLabel>학기와 성적</SectionLabel>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <label className="sr-only" htmlFor={`credits-${course.id}`}>
              이수학점
            </label>
            <select
              id={`credits-${course.id}`}
              value={credits}
              onChange={(e) => setCredits(e.target.value)}
              className={form.field}
            >
              {COURSE_CREDIT_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {value}학점
                </option>
              ))}
            </select>
            <label className="sr-only" htmlFor={`grade-${course.id}`}>
              등급
            </label>
            <select
              id={`grade-${course.id}`}
              value={grade}
              onChange={(e) => setGrade(e.target.value as CourseGrade | "")}
              className={form.field}
            >
              <option value="">등급 미입력</option>
              {COURSE_GRADES.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      <div>
        <div className="flex items-baseline justify-between">
          <SectionLabel>강의 시간</SectionLabel>
          <button
            type="button"
            onClick={addSlot}
            className="-my-3 inline-flex min-h-11 items-center gap-1 text-[15px] wght-620 text-[var(--color-apple-action)] hover:underline"
          >
            시간 추가
          </button>
        </div>
        <ul className="mt-3 flex flex-col gap-2">
          {slots.map((s, idx) => (
            <li key={s.id} className="flex flex-col gap-2 rounded-[16px] bg-group p-2.5">
              <div className="flex items-center gap-2">
                <select
                  value={s.weekday}
                  onChange={(e) => updateSlot(idx, { weekday: e.target.value as Weekday })}
                  className={form.field}
                >
                  {(Object.keys(WEEKDAYS_KO) as Weekday[]).map((w) => (
                    <option key={w} value={w}>
                      {WEEKDAYS_KO[w]}요일
                    </option>
                  ))}
                </select>
                {slots.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeSlot(idx)}
                    className="spring-press flex h-11 w-9 shrink-0 items-center justify-center rounded-full text-[var(--color-apple-muted)] transition-colors hover:text-[var(--color-urgent-strong)]"
                    aria-label="이 시간 삭제"
                  >
                    <CloseIcon />
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="time"
                  value={s.start}
                  onChange={(e) => updateSlot(idx, { start: e.target.value })}
                  className={`${form.field} min-w-0 flex-1`}
                />
                <span className="text-[15px] text-[var(--color-apple-muted)]">–</span>
                <input
                  type="time"
                  value={s.end}
                  onChange={(e) => updateSlot(idx, { end: e.target.value })}
                  className={`${form.field} min-w-0 flex-1`}
                />
              </div>
            </li>
          ))}
        </ul>
      </div>

      {error && <p className={plain.alert}>{error}</p>}

      <div className="mt-auto flex flex-col gap-2 pt-2 sm:flex-row">
        <button
          type="button"
          onClick={save}
          disabled={busy}
          className={`${plain.main} min-w-0 flex-1`}
        >
          {busy ? "저장 중…" : "저장"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className={`${plain.button} min-w-0 flex-1`}
        >
          취소
        </button>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <SectionLabel>{label}</SectionLabel>
      <div className="mt-2">{children}</div>
    </div>
  );
}

function CourseMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[11px] bg-group px-3 py-3">
      <p className="text-[15px] wght-620 text-[var(--color-apple-muted)]">{label}</p>
      <p className="mt-1 whitespace-pre-line text-[16px] leading-[1.35] wght-700 text-[var(--color-apple-ink)]">
        {value}
      </p>
    </div>
  );
}

function timeToMin(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

/* ─────────────────────────── Atoms ─────────────────────────── */

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="text-[15px] wght-700 text-[var(--color-apple-muted)]">{children}</p>;
}

function CloseIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden fill="none">
      <title>아이콘</title>
      <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function PencilIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 14 14" aria-hidden fill="none">
      <title>아이콘</title>
      <path
        d="M2 12l1-3 7-7 2 2-7 7-3 1z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}
