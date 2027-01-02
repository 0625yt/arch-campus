"use client";

import { Check, ChevronDown, ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AppleShell } from "@/components/apple-shell";
import { BackLink, PageHeader } from "@/components/page-header";
import {
  academicTermKey,
  academicTermLabel,
  COURSE_CREDIT_OPTIONS,
  COURSE_GRADES,
  type CourseGrade,
  calculateGpa,
  compareAcademicTerms,
  GRADE_POINTS,
  inferAcademicTerm,
  isCourseInTerm,
  parseAcademicTermKey,
  recentAcademicTerms,
  type SemesterTerm,
} from "@/lib/academic";
import { clientErrorMessage } from "@/lib/client-error";
import { archButton, archTone } from "@/lib/course-arch";
import type { CourseWeight } from "@/lib/data/course-weights";
import type { CourseListItem } from "@/lib/data/materials";
import type { SemesterGoal } from "@/lib/data/semester-goals";
import {
  type GradeValues,
  hasUnsavedGrades,
  onGradeSaveStatus,
  onGradesSaved,
  pendingGradeEdits,
  type SaveStatus,
  saveGradeEdits,
  type TargetGrade,
} from "./grade-save-queue";
import styles from "./grades.module.css";
import { NeededScoreCalculator } from "./needed-score";
import { projectSemester, type SemesterProjection } from "./projection";

export function Gradebook({
  initialCourses,
  selectedKey,
  initialGoal,
  courseWeights = {},
}: {
  initialCourses: CourseListItem[];
  selectedKey: string;
  initialGoal?: SemesterGoal;
  courseWeights?: Record<string, CourseWeight[]>;
}) {
  const router = useRouter();
  const [courses, setCourses] = useState(initialCourses);
  const goal = initialGoal ?? { targetGpa: null, targetCredits: null, reflection: null };
  const [adding, setAdding] = useState(false);
  useEffect(() => setCourses(initialCourses), [initialCourses]);
  useEffect(
    () =>
      onGradesSaved((courseId, saved) =>
        setCourses((current) =>
          current.map((item) => (item.id === courseId ? applySavedGrades(item, saved) : item)),
        ),
      ),
    [],
  );

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (hasUnsavedGrades()) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  const selected = parseAcademicTermKey(selectedKey) ?? inferAcademicTerm();
  const terms = useMemo(() => buildTermOptions(courses, selected), [courses, selected]);
  const termCourses = courses.filter((course) =>
    isCourseInTerm(course, selected.year, selected.term),
  );
  const semester = calculateGpa(termCourses);
  const cumulative = calculateGpa(courses);
  const projected = projectSemester(termCourses);

  return (
    <AppleShell>
      <BackLink href={`/dashboard?term=${selectedKey}`} label="홈" />
      <PageHeader
        className="mt-4"
        title="내 성적"
        actions={
          <label className={styles.termPicker}>
            <span className="sr-only">조회할 학기</span>
            <select
              value={selectedKey}
              onChange={(event) => router.push(`/dashboard/grades?term=${event.target.value}`)}
            >
              {terms.map(({ year, term }) => {
                const key = academicTermKey(year, term);
                return (
                  <option key={key} value={key}>
                    {academicTermLabel(year, term)}
                  </option>
                );
              })}
            </select>
            <ChevronDown size={16} aria-hidden />
          </label>
        }
      />

      {/* The semester as a row of stones: one per graded course, as tall as its grade. */}
      <section className={styles.summary} aria-label="성적 요약">
        <div className={styles.lead}>
          <p>학기 평점</p>
          <strong data-empty={semester.gpa === null || undefined}>
            {semester.gpa?.toFixed(2) ?? "아직 없음"}
          </strong>
          <span>
            {semester.gpa === null
              ? "성적을 고르면 4.5 만점으로 계산해요"
              : `4.5 만점, ${semester.gradedCredits}학점 반영`}
          </span>
          <Forecast projection={projected} />
        </div>
        <GradeStones courses={termCourses} />
        <dl className={styles.stats}>
          <Stat label="누적 평점" value={cumulative.gpa?.toFixed(2) ?? "없음"} />
          <Stat label="신청 학점" value={`${semester.registeredCredits}`} />
          <Stat label="취득 학점" value={`${semester.earnedCredits}`} />
        </dl>
      </section>

      {adding && (
        <AddCourseForm
          year={selected.year}
          term={selected.term}
          onCancel={() => setAdding(false)}
          onCreated={() => {
            setAdding(false);
            router.refresh();
          }}
        />
      )}

      <section className={styles.sheet}>
        <div className={styles.sectionHead}>
          <h2>수강 과목 {termCourses.length}개</h2>
          {!adding && (
            <button type="button" className={styles.softButton} onClick={() => setAdding(true)}>
              <Plus size={16} aria-hidden /> 과목 추가
            </button>
          )}
        </div>

        {termCourses.length > 0 ? (
          <div className={styles.courseList}>
            <div className={styles.tableHead} aria-hidden>
              <span>과목</span>
              <span>학점</span>
              <span>목표</span>
              <span>성적</span>
              <span />
            </div>
            {termCourses.map((course) => (
              <GradeRow key={course.id} course={course} />
            ))}
          </div>
        ) : (
          <div className={styles.empty}>
            <h3>이 학기에 등록된 과목이 없어요</h3>
            <p>과목을 직접 추가하거나 학교 시간표를 올리면 한 번에 채워져요.</p>
            <div>
              <button type="button" onClick={() => setAdding(true)}>
                과목 추가
              </button>
              <Link href={`/dashboard/calendar/import?kind=timetable&term=${selectedKey}`}>
                시간표 올리기 <ChevronRight size={14} aria-hidden />
              </Link>
            </div>
          </div>
        )}
      </section>

      <SemesterGoalPanel
        // Its fields belong to one semester; a new key starts them from that semester's goal.
        key={selectedKey}
        year={selected.year}
        term={selected.term}
        initialGoal={goal}
        currentGpa={semester.gpa}
        projectedGpa={projected.gpa}
      />

      {termCourses.length > 0 && (
        <NeededScoreCalculator courses={termCourses} weights={courseWeights} />
      )}

      <p className={styles.footnote}>
        P/NP 과목은 취득학점에만 반영되고 평점 계산에서는 제외돼요. 학교의 성적 규정이 다르면 학교
        학사 시스템을 최종 기준으로 확인해주세요.
      </p>
    </AppleShell>
  );
}

/** One stone per course, named underneath so colour is not the only way to tell them apart. */
function GradeStones({ courses }: { courses: CourseListItem[] }) {
  // A row of blank stones says nothing; the row appears with the first grade.
  if (!courses.some((course) => course.grade)) return null;
  return (
    <ul className={styles.stones} aria-label="과목별 성적">
      {courses.map((course) => {
        const points = course.grade ? GRADE_POINTS[course.grade] : undefined;
        return (
          <li key={course.id} title={course.name}>
            <div className={styles.stoneTrack}>
              <div
                className={styles.stoneBar}
                data-empty={points === undefined || undefined}
                style={
                  {
                    ...archButton(archTone(course.name, course.color)),
                    "--h": points === undefined ? 0.22 : 0.3 + (points / 4.5) * 0.7,
                  } as React.CSSProperties
                }
              >
                {course.grade}
              </div>
            </div>
            <span className={styles.stoneName}>{course.name}</span>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The semester if every open course ends at its target. Without any target it asks for one, since
 * that is the only input it needs; once every grade is in there is nothing left to predict.
 */
function Forecast({ projection }: { projection: SemesterProjection }) {
  if (projection.open === 0) return null;
  if (projection.gpa === null) {
    return (
      <div className={styles.forecast} data-empty>
        <p>
          <b>예상 평점</b>
          과목마다 목표 등급을 고르면 이번 학기 예상 평점을 보여드려요.
        </p>
        <button
          type="button"
          className={styles.softButton}
          onClick={() => {
            const select = document.querySelector<HTMLSelectElement>("[data-target-select]");
            select?.scrollIntoView({ block: "center", behavior: "smooth" });
            select?.focus({ preventScroll: true });
          }}
        >
          목표 고르기
        </button>
      </div>
    );
  }
  const missing = projection.open - projection.targeted;
  return (
    <div className={styles.forecast}>
      <p>
        <b>예상 평점</b>
        {missing > 0
          ? `목표대로 받으면, 목표 없는 ${missing}과목은 빼고 계산했어요`
          : "남은 과목을 목표대로 받으면"}
      </p>
      <strong>{projection.gpa?.toFixed(2)}</strong>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/**
 * One course: name on top, then credits / target / grade side by side with visible labels.
 * Every change saves on its own (no per-row save button), through grade-save-queue.
 */
function GradeRow({ course }: { course: CourseListItem }) {
  // Edits still on their way (or failed) win over the course row, e.g. after a term switch.
  const [values, setValues] = useState<GradeValues>(() => ({
    credits: String(course.credits ?? 3),
    grade: course.grade ?? "",
    targetGrade: course.targetGrade ?? "",
    ...pendingGradeEdits(course.id).values,
  }));
  const [status, setStatus] = useState<SaveStatus>(() => pendingGradeEdits(course.id).status);

  useEffect(() => {
    setStatus(pendingGradeEdits(course.id).status);
    return onGradeSaveStatus(course.id, setStatus);
  }, [course.id]);

  useEffect(() => {
    if (status !== "saved") return;
    const timer = window.setTimeout(() => setStatus("idle"), 1800);
    return () => window.clearTimeout(timer);
  }, [status]);

  function change(patch: Partial<GradeValues>) {
    setValues((current) => ({ ...current, ...patch }));
    // Older courses have no credits yet but show the default; save what the student sees, or
    // the course would stay out of the GPA.
    const edits = course.credits == null ? { credits: values.credits, ...patch } : patch;
    void saveGradeEdits(course.id, edits);
  }

  const meta = [course.professor, course.location].filter(Boolean).join(", ");

  return (
    <article className={styles.courseRow}>
      <div className={styles.courseIdentity}>
        <h3>{course.name}</h3>
        {meta && <p>{meta}</p>}
      </div>
      <label className={styles.field}>
        <span className={styles.fieldLabel}>학점</span>
        <select
          aria-label={`${course.name} 학점`}
          value={values.credits}
          onChange={(event) => change({ credits: event.target.value })}
        >
          {COURSE_CREDIT_OPTIONS.map((value) => (
            <option key={value} value={value}>
              {value}학점
            </option>
          ))}
        </select>
        <ChevronDown size={16} aria-hidden />
      </label>
      <label className={styles.field}>
        <span className={styles.fieldLabel}>목표</span>
        <select
          aria-label={`${course.name} 목표 등급`}
          data-target-select={course.grade ? undefined : ""}
          value={values.targetGrade}
          onChange={(event) => change({ targetGrade: event.target.value as TargetGrade | "" })}
        >
          <option value="">미설정</option>
          {(["A+", "A", "B+", "B"] as const).map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
        <ChevronDown size={16} aria-hidden />
      </label>
      <label
        className={styles.field}
        data-graded={values.grade in GRADE_POINTS || undefined}
        style={archButton(archTone(course.name, course.color)) as React.CSSProperties}
      >
        <span className={styles.fieldLabel}>성적</span>
        <select
          aria-label={`${course.name} 성적`}
          value={values.grade}
          onChange={(event) => change({ grade: event.target.value as CourseGrade | "" })}
        >
          <option value="">미입력</option>
          {COURSE_GRADES.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
        <ChevronDown size={16} aria-hidden />
      </label>
      <div className={styles.saveState} aria-live="polite">
        {status === "saving" && "저장 중"}
        {status === "saved" && (
          <>
            <Check size={13} aria-hidden /> 저장됨
          </>
        )}
        {status === "error" && (
          <button type="button" onClick={() => change({})}>
            저장 안 됨, 다시 시도
          </button>
        )}
      </div>
    </article>
  );
}

function SemesterGoalPanel({
  year,
  term,
  initialGoal,
  currentGpa,
  projectedGpa,
}: {
  year: number;
  term: SemesterTerm;
  initialGoal: SemesterGoal;
  currentGpa: number | null;
  projectedGpa: number | null;
}) {
  const [targetGpa, setTargetGpa] = useState(initialGoal.targetGpa?.toFixed(2) ?? "");
  const [targetCredits, setTargetCredits] = useState(String(initialGoal.targetCredits ?? ""));
  const [reflection, setReflection] = useState(initialGoal.reflection ?? "");
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const goalValue = targetGpa === "" ? null : Number(targetGpa);
  const comparison =
    (projectedGpa ?? currentGpa) !== null && goalValue !== null
      ? Math.round(((projectedGpa ?? currentGpa ?? 0) - goalValue) * 100) / 100
      : null;

  async function save() {
    setStatus("saving");
    try {
      const response = await fetch("/api/academic-goals", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          year,
          term,
          targetGpa: goalValue,
          targetCredits: targetCredits === "" ? null : Number(targetCredits),
          reflection: reflection || null,
        }),
      });
      const result = (await response.json()) as { ok: boolean; error?: string };
      if (!response.ok || !result.ok) throw new Error(result.error ?? "저장 실패");
      setStatus("saved");
      window.setTimeout(() => setStatus("idle"), 1800);
    } catch {
      setStatus("error");
    }
  }

  return (
    <section className={`${styles.sheet} ${styles.goalPanel}`}>
      <div className={styles.goalIntro}>
        <h2>이번 학기 목표</h2>
        <span>
          {comparison === null
            ? "목표 평점과 과목별 목표 등급을 입력하면 예상치를 보여드려요."
            : comparison < 0.005 && comparison > -0.005
              ? "현재 예상이 목표와 같아요."
              : comparison > 0
                ? `현재 예상이 목표보다 ${comparison.toFixed(2)} 높아요.`
                : `목표까지 ${Math.abs(comparison).toFixed(2)} 남았어요.`}
        </span>
      </div>
      <label>
        <span>목표 평점</span>
        <input
          type="number"
          min="0"
          max="4.5"
          step="0.01"
          value={targetGpa}
          onChange={(event) => setTargetGpa(event.target.value)}
          placeholder="4.00"
        />
      </label>
      <label>
        <span>목표 취득학점</span>
        <input
          type="number"
          min="0"
          max="30"
          step="0.5"
          value={targetCredits}
          onChange={(event) => setTargetCredits(event.target.value)}
          placeholder="18"
        />
      </label>
      <label className={styles.reflectionField}>
        <span>학기 메모</span>
        <textarea
          value={reflection}
          onChange={(event) => setReflection(event.target.value)}
          maxLength={2000}
          placeholder="이번 학기의 목표와 다음에 바꿀 점을 남겨보세요."
        />
      </label>
      <button
        type="button"
        className={styles.softButton}
        onClick={save}
        disabled={status === "saving"}
      >
        {status === "saving"
          ? "저장 중…"
          : status === "saved"
            ? "저장됨"
            : status === "error"
              ? "다시 저장"
              : "목표 저장"}
      </button>
    </section>
  );
}

function applySavedGrades(course: CourseListItem, saved: Partial<GradeValues>): CourseListItem {
  return {
    ...course,
    ...(saved.credits !== undefined && { credits: Number(saved.credits) }),
    ...(saved.grade !== undefined && { grade: saved.grade || null }),
    ...(saved.targetGrade !== undefined && { targetGrade: saved.targetGrade || null }),
  };
}

function AddCourseForm({
  year,
  term,
  onCancel,
  onCreated,
}: {
  year: number;
  term: SemesterTerm;
  onCancel: () => void;
  onCreated: () => void;
}) {
  const [name, setName] = useState("");
  const [professor, setProfessor] = useState("");
  const [credits, setCredits] = useState("3");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/courses", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name,
          professor: professor || null,
          category: "semester",
          semesterYear: year,
          semesterTerm: term,
          credits: Number(credits),
        }),
      });
      const result = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !result.ok) throw new Error(result.error ?? "과목을 추가하지 못했어요");
      onCreated();
    } catch (cause) {
      setError(clientErrorMessage(cause, "잠시 후 다시 시도해주세요"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={`${styles.sheet} ${styles.addForm}`} onSubmit={submit}>
      <div>
        <h2>{academicTermLabel(year, term)} 과목 추가</h2>
      </div>
      <label>
        <span>과목명</span>
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
          maxLength={60}
        />
      </label>
      <label>
        <span>교수명</span>
        <input
          value={professor}
          onChange={(event) => setProfessor(event.target.value)}
          maxLength={60}
          placeholder="선택"
        />
      </label>
      <label className={styles.field}>
        <span>학점</span>
        <select value={credits} onChange={(event) => setCredits(event.target.value)}>
          {COURSE_CREDIT_OPTIONS.map((value) => (
            <option key={value} value={value}>
              {value}학점
            </option>
          ))}
        </select>
        <ChevronDown size={16} aria-hidden />
      </label>
      {error && (
        <p role="alert" className={styles.formError}>
          {error}
        </p>
      )}
      <div className={styles.formActions}>
        <button type="button" onClick={onCancel} disabled={busy}>
          취소
        </button>
        <button type="submit" disabled={busy}>
          {busy ? "추가 중…" : "과목 추가"}
        </button>
      </div>
    </form>
  );
}

function buildTermOptions(
  courses: CourseListItem[],
  selected: { year: number; term: SemesterTerm },
): Array<{ year: number; term: SemesterTerm }> {
  const map = new Map<string, { year: number; term: SemesterTerm }>();
  for (const value of recentAcademicTerms()) {
    map.set(academicTermKey(value.year, value.term), value);
  }
  map.set(academicTermKey(selected.year, selected.term), selected);
  for (const course of courses) {
    if (!course.semesterYear || !course.semesterTerm) continue;
    const value = { year: course.semesterYear, term: course.semesterTerm };
    map.set(academicTermKey(value.year, value.term), value);
  }
  return [...map.values()].sort(compareAcademicTerms);
}
