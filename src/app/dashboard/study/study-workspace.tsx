"use client";

import {
  BookOpen,
  CalendarPlus,
  ChevronDown,
  ClipboardList,
  FileUp,
  RotateCcw,
  Search,
  Settings2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import { AppleShell } from "@/components/apple-shell";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { CourseStack } from "@/components/course-stack";
import { Chevron, GlyphTile } from "@/components/group";
import ui from "@/components/group.module.css";
import { pingSidebarCourses } from "@/components/sidebar";
import {
  academicTermKey,
  academicTermLabel,
  compareAcademicTerms,
  parseAcademicTermKey,
  type SemesterTerm,
} from "@/lib/academic";
import { clientErrorMessage } from "@/lib/client-error";
import { archButton } from "@/lib/course-arch";
import type { CourseStepInput } from "@/lib/course-steps";
import type { Activity } from "@/lib/data/activity";
import type { CourseListItem } from "@/lib/data/materials";
import { searchText } from "@/lib/search-text";
import { cn } from "@/lib/utils";
import { AddPersonalButton } from "./add-personal-button";
import { CourseStage } from "./course-stage";
import s from "./study.module.css";

/** A first upload with no course; the page opens on its upload box. */
const UPLOAD_WITHOUT_COURSE = "/dashboard/study/unassigned#upload-zone";

const SHORTCUTS = [
  {
    href: "/dashboard/study/plans",
    title: "시험 준비실",
    detail: "교수님 공지로 범위와 계획 정리",
    Icon: ClipboardList,
  },
  {
    href: "/dashboard/review",
    title: "오답 복습",
    detail: "틀린 문제와 복습 카드",
    Icon: RotateCcw,
  },
];

const filters = [
  { id: "all", label: "전체" },
  { id: "semester", label: "학기 과목" },
  { id: "personal", label: "개인 공부" },
] as const;

export function StudyWorkspace({
  courses,
  recent,
  hasUnassigned = false,
  progress = {},
}: {
  courses: CourseListItem[];
  recent: Activity[];
  hasUnassigned?: boolean;
  /** Per-course counts for the step bars, keyed by course id. */
  progress?: Record<string, CourseStepInput>;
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
  const [searchOpen, setSearchOpen] = useState(false);
  const searchToggleRef = useRef<HTMLButtonElement>(null);
  // Weekday is read after mount so the server's time zone never decides the order.
  const [todayKey, setTodayKey] = useState<string | null>(null);
  useEffect(() => setTodayKey(WEEKDAYS[new Date().getDay()]), []);
  const termOptions = useMemo(() => collectCourseTerms(courses), [courses]);
  const [selectedTermKey, setSelectedTermKey] = useState(termOptions[0]?.key ?? "");
  const activeTerm = termOptions.find((option) => option.key === selectedTermKey) ?? termOptions[0];
  const activeTermKey = activeTerm?.key ?? "";
  const selectedTerm = parseAcademicTermKey(activeTermKey);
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
        text: clientErrorMessage(error, "학기 과목을 삭제하지 못했어요."),
      });
    }
  }

  const ordered = todayKey
    ? [...visible].sort((a, b) => Number(isToday(b, todayKey)) - Number(isToday(a, todayKey)))
    : visible;
  const hasToday = todayKey !== null && ordered.some((course) => isToday(course, todayKey));

  return (
    <AppleShell width="wide" className={s.workspace}>
      <header className={s.hero}>
        <div className={s.heroCopy}>
          <h1>공부</h1>
        </div>
        <div className={s.heroTools}>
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
                {/* Says why the running term can be missing from the list. */}
                <option disabled>과목이 있는 학기만 보여요</option>
              </select>
              <ChevronDown size={16} strokeWidth={2.2} aria-hidden />
            </label>
          )}
        </div>
      </header>

      <div className={s.layout}>
        <section id="study-library" className={s.library} aria-labelledby="study-library-title">
          <h2 id="study-library-title" className="sr-only">
            공부할 과목{hasToday ? ", 오늘 수업 있는 과목 먼저" : ""}
          </h2>
          {semesterNotice && (
            <p
              role={semesterNotice.error ? "alert" : "status"}
              className="pb-2 text-sm text-fg-muted"
            >
              {semesterNotice.text}
            </p>
          )}
          <CourseStage
            toolbar={
              courses.length > 0 && (
                <>
                  <div className={s.toolbar}>
                    <div className={s.toolbarControls}>
                      {personalCount > 0 && (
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
                      )}
                      <button
                        ref={searchToggleRef}
                        type="button"
                        className={s.iconButton}
                        aria-label="과목 검색"
                        aria-expanded={searchOpen || Boolean(query)}
                        onClick={() => {
                          setSearchOpen((open) => !open);
                          requestAnimationFrame(() => searchRef.current?.focus());
                        }}
                      >
                        <Search size={19} aria-hidden />
                      </button>
                    </div>
                    {(searchOpen || query) && (
                      <div className={s.search}>
                        <Search size={16} aria-hidden />
                        <input
                          ref={searchRef}
                          aria-label="과목 검색어"
                          placeholder="과목, 교수님, 강의실 검색"
                          value={query}
                          onChange={(event) => setQuery(event.target.value)}
                        />
                        <button
                          type="button"
                          aria-label="검색 닫기"
                          onClick={() => {
                            setQuery("");
                            setSearchOpen(false);
                            searchToggleRef.current?.focus();
                          }}
                        >
                          <X size={15} aria-hidden />
                        </button>
                      </div>
                    )}
                  </div>
                  {searchTerms.length > 0 && (
                    <p role="status" className={s.resultCount}>
                      “{query.trim()}” 검색 결과 {visible.length}개
                    </p>
                  )}
                </>
              )
            }
            items={ordered.map((course) => ({
              course,
              progress: progress[course.id] ?? {
                materials: course.materialCount,
                summarized: course.materialCount,
                quizzes: 0,
                dueCards: 0,
                retention: null,
              },
              today: todayKey ? todayLabel(course, todayKey) : null,
            }))}
            empty={
              <div className={s.empty}>
                {searchTerms.length === 0 && (
                  <CourseStack tone="blue" stage={0} className={s.emptyArch} />
                )}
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
                      : courses.length === 0
                        ? "시간표를 올리면 과목이 한 번에 만들어져요. 과목 없이 강의자료부터 올려도 바로 요약해요."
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
                      <Link
                        href={timetableHref}
                        className={ui.stone}
                        style={archButton("blue") as CSSProperties}
                      >
                        시간표로 시작하기
                      </Link>
                    )}
                    <AddPersonalButton variant={filter === "personal" ? "primary" : "ghost"} />
                    {courses.length === 0 && filter !== "personal" && (
                      <Link href={UPLOAD_WITHOUT_COURSE} className={s.emptyQuiet}>
                        자료부터 올리기
                      </Link>
                    )}
                  </div>
                )}
              </div>
            }
          />
          {/* With no course yet, the panel above offers the same three ways to begin. */}
          {courses.length > 0 && (
            <div className={s.libraryActions}>
              <Link href={timetableHref}>
                <CalendarPlus size={15} aria-hidden />
                <span>시간표 등록</span>
              </Link>
              <AddPersonalButton variant="ghost" />
              <Link href={hasUnassigned ? "/dashboard/study/unassigned" : UPLOAD_WITHOUT_COURSE}>
                <FileUp size={15} aria-hidden />
                <span>{hasUnassigned ? "과목 미분류 자료" : "과목 없이 올리기"}</span>
              </Link>
              {selectedTerm && visibleSemesterCount > 0 && filter !== "personal" && (
                <details className={s.management}>
                  <summary>
                    <Settings2 size={15} aria-hidden />
                    학기 관리
                  </summary>
                  <button
                    type="button"
                    className="min-h-11 rounded-[16px] px-2 text-xs text-fg-muted hover:bg-surface-strong hover:text-[var(--color-urgent-strong)]"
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
          )}
        </section>

        <aside className={s.side} aria-label="이어서 하기와 시험 준비">
          {latest && (
            <section aria-labelledby="study-resume-title">
              <div className={ui.caption}>
                <h2 id="study-resume-title">이어서 하기</h2>
              </div>
              <div className={ui.group}>
                <Link href={latest.href} className={ui.row}>
                  <GlyphTile>
                    <BookOpen size={18} strokeWidth={2} />
                  </GlyphTile>
                  <span className="min-w-0">
                    <strong className={ui.rowTitle}>{latest.title}</strong>
                    <span className={ui.rowSub}>
                      {[latest.kindLabel, latest.detail].filter(Boolean).join(", ")}
                    </span>
                  </span>
                  <span className={ui.rowEnd}>
                    <Chevron />
                  </span>
                </Link>
              </div>
            </section>
          )}
          <nav aria-label="공부 바로가기">
            <ul className={ui.group}>
              {SHORTCUTS.map(({ href, title, detail, Icon }) => (
                <li key={href}>
                  <Link href={href} className={ui.row}>
                    <GlyphTile>
                      <Icon size={18} strokeWidth={2} />
                    </GlyphTile>
                    <span className="min-w-0">
                      <strong className={ui.rowTitle}>{title}</strong>
                      <span className={ui.rowSub}>{detail}</span>
                    </span>
                    <span className={ui.rowEnd}>
                      <Chevron />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          {activityHistory.length > 0 && (
            <section className={s.activity} aria-labelledby="recent-study-title">
              <div className={ui.caption}>
                <h2 id="recent-study-title">최근 학습 기록</h2>
                <Link href="/dashboard/history">전체 기록</Link>
              </div>
              <ul className={cn(ui.group, s.activityList)}>
                {activityHistory.slice(0, 4).map((activity) => (
                  <li key={activity.id}>
                    <Link href={activity.href}>
                      <strong className={ui.rowTitle}>{activity.title}</strong>
                      <span className={ui.rowSub}>{activity.kindLabel}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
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

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

function todaySchedule(course: CourseListItem, todayKey: string) {
  const slot = course.schedule?.find((entry) => entry.trim().startsWith(todayKey));
  if (!slot) return null;
  return slot.trim().slice(todayKey.length).trim().split("-")[0] || null;
}

function todayLabel(course: CourseListItem, todayKey: string) {
  const start = todaySchedule(course, todayKey);
  return start && `오늘 ${start}`;
}

function isToday(course: CourseListItem, todayKey: string) {
  return todaySchedule(course, todayKey) !== null;
}

function courseTermKey(course: CourseListItem) {
  return course.semesterYear && course.semesterTerm
    ? academicTermKey(course.semesterYear, course.semesterTerm)
    : "undated";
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
