"use client";

import {
  ArrowUpRight,
  BookOpen,
  CalendarPlus,
  Clock3,
  FileText,
  MapPin,
  Search,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type CSSProperties, useMemo, useRef, useState } from "react";
import { AppleShell } from "@/components/apple-shell";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { pingSidebarCourses } from "@/components/sidebar";
import {
  academicTermKey,
  academicTermLabel,
  compareAcademicTerms,
  parseAcademicTermKey,
  type SemesterTerm,
} from "@/lib/academic";
import { courseAccentRgb } from "@/lib/course-palette";
import type { Activity } from "@/lib/data/activity";
import type { CourseListItem } from "@/lib/data/materials";
import { AddPersonalButton } from "./add-personal-button";
import { CourseActionsMenu } from "./course-actions-menu";
import { CourseContextWrapper } from "./course-context-wrapper";
import s from "./study.module.css";

const filters = [
  { id: "all", label: "전체" },
  { id: "semester", label: "선택 학기" },
  { id: "personal", label: "개인 공부" },
] as const;

export function StudyWorkspace({
  courses,
  recent,
  hasUnassigned = false,
}: {
  courses: CourseListItem[];
  recent: Activity[];
  hasUnassigned?: boolean;
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<(typeof filters)[number]["id"]>("all");
  const [query, setQuery] = useState("");
  const [semesterConfirmation, setSemesterConfirmation] = useState<{
    term: string;
    label: string;
    ids: string[];
  } | null>(null);
  const [semesterNotice, setSemesterNotice] = useState<{ error: boolean; text: string } | null>(
    null,
  );
  const searchRef = useRef<HTMLInputElement>(null);
  const termOptions = useMemo(() => collectCourseTerms(courses), [courses]);
  const [selectedTermKey, setSelectedTermKey] = useState(termOptions[0]?.key ?? "");
  const activeTerm = termOptions.find((option) => option.key === selectedTermKey) ?? termOptions[0];
  const activeTermKey = activeTerm?.key ?? "";
  const selectedTerm = parseAcademicTermKey(activeTermKey);
  const totalMaterials = courses.reduce((sum, course) => sum + course.materialCount, 0);
  const searchTerms = searchText(query).split(/\s+/u).filter(Boolean);
  const semesterCourses = courses.filter(
    (course) => course.category === "semester" && courseTermKey(course) === activeTermKey,
  );
  const visible = courses.filter(
    (course) =>
      (course.category === "personal"
        ? filter !== "semester"
        : filter !== "personal" && courseTermKey(course) === activeTermKey) &&
      searchTerms.every((term) =>
        searchText(
          [course.name, course.professor, course.location].filter(Boolean).join(" "),
        ).includes(term),
      ),
  );
  const visibleSemesterCount = semesterCourses.length;
  const personalCount = courses.filter((course) => course.category === "personal").length;
  const [latest, ...activityHistory] = recent;
  const timetableHref = `/dashboard/calendar/import?kind=timetable${selectedTerm ? `&term=${activeTermKey}` : ""}`;

  async function clearSemester() {
    if (!semesterConfirmation) return;
    try {
      const response = await fetch("/api/courses/semester", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ term: semesterConfirmation.term, ids: semesterConfirmation.ids }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok)
        throw new Error(result.error ?? "학기 과목을 삭제하지 못했어요.");
      setSemesterNotice({
        error: false,
        text: `${semesterConfirmation.label} 과목 ${result.count}개를 삭제했어요.`,
      });
      setSemesterConfirmation(null);
      pingSidebarCourses();
      router.refresh();
    } catch (error) {
      setSemesterConfirmation(null);
      setSemesterNotice({
        error: true,
        text: error instanceof Error ? error.message : "학기 과목을 삭제하지 못했어요.",
      });
    }
  }

  return (
    <AppleShell width="wide" className={s.workspace}>
      <header className={s.hero}>
        <div className={s.heroCopy}>
          <h1>공부 공간</h1>
          <p className={s.heroCount}>
            과목 {courses.length}개 <span aria-hidden>·</span> 과목 자료 {totalMaterials}개
          </p>
          <div className={s.heroActions}>
            <Link href="/dashboard/study/plans">
              시험 준비실 <ArrowUpRight size={15} aria-hidden />
            </Link>
            <Link href="/dashboard/review">
              오답 복습 <ArrowUpRight size={15} aria-hidden />
            </Link>
          </div>
        </div>
        {latest && (
          <Link href={latest.href} className={s.resume}>
            <span className={s.resumeLabel}>
              <Clock3 size={14} aria-hidden /> 최근 활동 이어가기
            </span>
            <strong>{latest.title}</strong>
            <span className={s.resumeFoot}>
              {latest.kindLabel} <ArrowUpRight size={17} aria-hidden />
            </span>
          </Link>
        )}
      </header>

      <section id="study-library" className={s.library} aria-labelledby="study-library-title">
        <div className={s.sectionHeading}>
          <div>
            <h2 id="study-library-title">내 과목</h2>
          </div>
          <div className={s.libraryActions}>
            <Link href={timetableHref}>
              <CalendarPlus size={15} aria-hidden />
              <span>시간표 등록</span>
            </Link>
            <AddPersonalButton variant="ghost" />
            {hasUnassigned && <Link href="/dashboard/study/unassigned">과목 미분류 자료</Link>}
          </div>
        </div>
        <div className={s.toolbar}>
          <div className={s.toolbarControls}>
            {termOptions.length > 0 && (
              <label className={s.termPicker}>
                <span className="sr-only">공부할 학기</span>
                <select
                  value={activeTermKey}
                  onChange={(event) => {
                    setSelectedTermKey(event.target.value);
                    if (filter === "personal") setFilter("semester");
                  }}
                >
                  {termOptions.map(({ key, label }) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <fieldset className={s.filters} aria-label="과목 분류">
              {filters.map((item) => {
                const count =
                  item.id === "personal"
                    ? personalCount
                    : item.id === "semester"
                      ? visibleSemesterCount
                      : visibleSemesterCount + personalCount;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={filter === item.id}
                    onClick={() => setFilter(item.id)}
                  >
                    {item.label}
                    <span>{count}</span>
                  </button>
                );
              })}
            </fieldset>
          </div>
          <div className={s.search}>
            <Search size={16} aria-hidden />
            <input
              ref={searchRef}
              aria-label="과목 검색"
              placeholder="과목, 교수님, 강의실 검색"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {query && (
              <button
                type="button"
                aria-label="검색어 지우기"
                onClick={() => {
                  setQuery("");
                  searchRef.current?.focus();
                }}
              >
                <X size={15} aria-hidden />
              </button>
            )}
          </div>
        </div>
        <div className={s.libraryStatus}>
          <p role="status" className={s.resultCount}>
            {searchTerms.length > 0
              ? `“${query.trim()}” 검색 결과 ${visible.length}개`
              : filter === "personal" || !activeTerm
                ? `${visible.length}개의 과목`
                : `${activeTerm.label} · ${visible.length}개의 과목`}
          </p>
          {selectedTerm && visibleSemesterCount > 0 && filter !== "personal" && (
            <details className={s.management}>
              <summary>학기 관리</summary>
              <button
                type="button"
                className="ml-auto min-h-11 rounded-md px-2 text-xs text-fg-muted hover:bg-surface-strong hover:text-[var(--color-urgent)]"
                onClick={() => {
                  setSemesterNotice(null);
                  setSemesterConfirmation({
                    term: activeTermKey,
                    label: academicTermLabel(selectedTerm.year, selectedTerm.term),
                    ids: semesterCourses.map((course) => course.id),
                  });
                }}
              >
                이 학기 과목 전체 삭제
              </button>
            </details>
          )}
        </div>
        {semesterNotice && (
          <p
            role={semesterNotice.error ? "alert" : "status"}
            className="pb-2 text-sm text-fg-muted"
          >
            {semesterNotice.text}
          </p>
        )}
        {visible.length > 0 ? (
          <div className={s.courseGrid}>
            {visible.map((course, index) => (
              <CourseCard key={course.id} course={course} index={index} />
            ))}
          </div>
        ) : (
          <div className={s.empty}>
            <BookOpen size={30} strokeWidth={1.2} aria-hidden />
            <h3>
              {searchTerms.length > 0
                ? "찾는 과목이 없어요"
                : filter === "personal"
                  ? "개인 공부 주제를 추가해 보세요"
                  : courses.length === 0
                    ? "첫 공부 공간을 만들어 보세요"
                    : "이번 학기 과목을 불러오세요"}
            </h3>
            <p>
              {searchTerms.length > 0
                ? "과목 이름이나 강의실을 짧게 입력해 보세요."
                : filter === "personal"
                  ? "자격증이나 관심 분야 자료를 주제별로 모을 수 있어요."
                  : "시간표를 올리면 과목이 한 번에 만들어져요. 개인 공부는 주제를 직접 추가할 수 있어요."}
            </p>
            {searchTerms.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setFilter("all");
                  searchRef.current?.focus();
                }}
              >
                검색 초기화
              </button>
            ) : (
              <div className={s.emptyActions}>
                {filter !== "personal" && (
                  <Link href={timetableHref}>
                    시간표로 시작하기 <ArrowUpRight size={15} aria-hidden />
                  </Link>
                )}
                <AddPersonalButton variant={filter === "personal" ? "primary" : "ghost"} />
              </div>
            )}
          </div>
        )}
      </section>

      {activityHistory.length > 0 && (
        <section className={s.activity} aria-labelledby="recent-study-title">
          <div className={s.sectionHeading}>
            <div>
              <h2 id="recent-study-title">최근 학습 기록</h2>
            </div>
            <Link className={s.textLink} href="/dashboard/history">
              전체 기록 <ArrowUpRight size={15} aria-hidden />
            </Link>
          </div>
          <ul>
            {activityHistory.map((activity) => (
              <li key={activity.id}>
                <Link href={activity.href}>
                  <span className={s.activityBody}>
                    <strong>{activity.title}</strong>
                    {activity.detail && <small>{activity.detail}</small>}
                  </span>
                  <span className={s.activityKind}>{activity.kindLabel}</span>
                  <ArrowUpRight size={16} aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {semesterConfirmation && (
        <ConfirmDialog
          open
          title={`${semesterConfirmation.label} 과목 ${semesterConfirmation.ids.length}개 삭제`}
          description="이 학기의 과목, 수업 시간표, 과목 성적과 시험 설정이 삭제돼요. 자료와 만들어 둔 문제는 과목 미분류에 보관돼요. 다른 학기와 개인 공부 과목은 유지됩니다."
          confirmLabel="이 학기 과목 삭제"
          destructive
          focusCancel
          onClose={() => setSemesterConfirmation(null)}
          onConfirm={clearSemester}
        />
      )}
    </AppleShell>
  );
}

function CourseCard({ course, index }: { course: CourseListItem; index: number }) {
  const isPersonal = course.category === "personal";
  const accent = courseAccentRgb(course.name, course.color);
  const props = {
    courseId: course.id,
    initialName: course.name,
    initialProfessor: course.professor,
    initialColor: course.color,
    isPersonal,
  };
  return (
    <CourseContextWrapper {...props}>
      <article
        className={s.courseCard}
        style={
          {
            "--course-rgb": `${accent.r} ${accent.g} ${accent.b}`,
            "--card-order": Math.min(index, 8),
          } as CSSProperties
        }
      >
        <div className={s.courseMenu}>
          <CourseActionsMenu {...props} />
        </div>
        <Link
          className={s.courseLink}
          href={`/dashboard/study/${course.id}${course.materialCount ? "" : "#upload-zone"}`}
        >
          <div className={s.courseTop}>
            <span>
              {isPersonal
                ? "개인 공부"
                : [
                    course.semesterYear && course.semesterTerm
                      ? academicTermLabel(course.semesterYear, course.semesterTerm)
                      : null,
                    course.professor || "교수 정보 미등록",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
            </span>
          </div>
          <h3>{course.name}</h3>
          <div className={s.courseMeta}>
            {!isPersonal && (
              <span>
                <MapPin size={13} aria-hidden />
                {course.location || "강의실 미등록"}
              </span>
            )}
            {course.schedule?.length ? (
              <span>
                <Clock3 size={13} aria-hidden />
                {course.schedule.join(" · ")}
              </span>
            ) : null}
          </div>
          <div className={s.courseFooter}>
            <span>
              <FileText size={14} aria-hidden />
              자료 <b>{course.materialCount}</b>
            </span>
            <span className={s.openCourse}>
              {course.materialCount ? "공부 시작" : "자료 올리기"}
              <ArrowUpRight size={16} aria-hidden />
            </span>
          </div>
        </Link>
      </article>
    </CourseContextWrapper>
  );
}

function courseTermKey(course: CourseListItem) {
  return course.semesterYear && course.semesterTerm
    ? academicTermKey(course.semesterYear, course.semesterTerm)
    : "undated";
}

function searchText(value: string) {
  return value.normalize("NFC").trim().toLocaleLowerCase("ko-KR");
}

function collectCourseTerms(courses: CourseListItem[]) {
  const terms = new Map<string, { year: number; term: SemesterTerm }>();
  for (const course of courses) {
    if (course.category !== "semester" || !course.semesterYear || !course.semesterTerm) continue;
    const value = { year: course.semesterYear, term: course.semesterTerm };
    terms.set(academicTermKey(value.year, value.term), value);
  }
  const options = [...terms.values()].sort(compareAcademicTerms).map(({ year, term }) => ({
    key: academicTermKey(year, term),
    label: academicTermLabel(year, term),
  }));
  if (
    courses.some((course) => course.category === "semester" && courseTermKey(course) === "undated")
  ) {
    options.push({ key: "undated", label: "학기 미지정" });
  }
  return options;
}
