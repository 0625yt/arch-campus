"use client";

import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  Check,
  Clock3,
  FileText,
  MapPin,
} from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { GpaSummary } from "@/lib/academic";
import {
  courseAccentRgb,
  courseHex,
  courseScheduleBackground,
  hexPastelInk,
  hexPastelMeta,
} from "@/lib/course-palette";
import type { CourseListItem } from "@/lib/data/materials";
import {
  buildTimetable,
  type CourseSlot,
  isKstToday,
  layoutCourseSlots,
  type Weekday,
} from "@/lib/timetable-grid";
import styles from "./campus.module.css";
import timetableStyles from "./timetable-hero.module.css";
import { useIsDark, useIsMobile } from "./use-mobile";

const DAY_LABELS_KO: Record<Weekday, string> = {
  MON: "월",
  TUE: "화",
  WED: "수",
  THU: "목",
  FRI: "금",
  SAT: "토",
  SUN: "일",
};

const HEADER_PX = 36;
const GUTTER_PX_MOBILE = 45;
const GUTTER_PX_DESKTOP = 54;
/** 첫(09:00)·끝 시간 라벨이 헤더/하단 경계에 안 먹히게 콘텐츠 상하 여백. */
const BODY_PAD_PX = 10;
/** 강의명·강의실이 들어가는 최소 높이. 짧은 화면에서는 읽기 가능한 크기로 스크롤. */
const FLOOR_HOUR_PX = 48;
const CORE_WEEKDAYS: Weekday[] = ["MON", "TUE", "WED", "THU", "FRI"];

/* ─────────────────────────── Public API ─────────────────────────── */

/** 페이지 상단에 박는 heading + now readout — heading은 grid 밖에서 작은 라인으로. */
export function TimetableHeading({
  courses,
  studentName,
  semesterGpa,
  cumulativeGpa,
  semesterLabel,
}: {
  courses: CourseListItem[];
  studentName: string | null;
  semesterGpa: GpaSummary;
  cumulativeGpa: GpaSummary;
  semesterLabel: string;
}) {
  const semesterCourses = courses.filter((course) => course.category === "semester");
  return (
    <header className={styles.heading}>
      <div>
        <h1 className={styles.title}>
          {studentName && `${studentName}님의 `}
          <span className={styles.termLabel}>{semesterLabel}</span>
        </h1>
        {semesterCourses.length > 0 && (
          <p className={styles.subtitle}>등록 과목 {semesterCourses.length}개</p>
        )}
      </div>
      {(semesterGpa.registeredCredits > 0 ||
        semesterGpa.gpa !== null ||
        cumulativeGpa.gpa !== null) && (
        <section className={styles.summary} aria-label="학기 성적 요약">
          <span title="이번 학기 평점">
            <strong>{semesterGpa.gpa?.toFixed(2) ?? "—"}</strong> 학기
          </span>
          <span title="전체 학기 누적 평점">
            <strong>{cumulativeGpa.gpa?.toFixed(2) ?? "—"}</strong> 누적
          </span>
          <span title="이번 학기 신청 학점">
            <strong>{semesterGpa.registeredCredits || "—"}</strong> 학점
          </span>
        </section>
      )}
    </header>
  );
}

export function TimetableHero({
  courses,
  now,
  onPickCourse,
  currentTerm = true,
  timetableImportHref = "/dashboard/calendar/import?kind=timetable",
}: {
  courses: CourseListItem[];
  now: Date;
  onPickCourse: (course: CourseListItem) => void;
  currentTerm?: boolean;
  timetableImportHref?: string;
}) {
  const semester = useMemo(() => courses.filter((c) => c.category === "semester"), [courses]);
  const data = useTimetableData(courses);

  if (data.slots.length === 0) {
    return <EmptyTimetableHero importHref={timetableImportHref} />;
  }

  return (
    <TimetableGrid
      data={data}
      now={now}
      currentTerm={currentTerm}
      onPickCourse={(slot) => {
        const course = semester.find((c) => c.id === slot.courseId);
        if (course) onPickCourse(course);
      }}
    />
  );
}

/* ─────────────────────────── Hooks ─────────────────────────── */

function useTimetableData(courses: CourseListItem[]) {
  return useMemo(() => {
    const semester = courses.filter((c) => c.category === "semester");
    return buildTimetable(
      semester.map((c) => ({
        id: c.id,
        name: c.name,
        professor: c.professor,
        location: c.location ?? null,
        color: c.color,
        schedule: c.schedule,
      })),
    );
  }, [courses]);
}

/** 요소의 실제 높이를 ResizeObserver로 추적 — 시간당 픽셀 동적 계산용. */
function useMeasuredHeight() {
  const ref = useRef<HTMLElement | null>(null);
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setHeight(el.clientHeight);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, height };
}

/* ─────────────────────────── Grid ─────────────────────────── */

type View = "week" | "today" | "list";

function TimetableGrid({
  data,
  now,
  currentTerm,
  onPickCourse,
}: {
  data: ReturnType<typeof buildTimetable>;
  now: Date;
  currentTerm: boolean;
  onPickCourse: (slot: CourseSlot) => void;
}) {
  // 첫 진입은 항상 "한 주" 뷰. 모바일이라고 today로 강제하지 않는다 —
  // 예전엔 리사이즈/마운트마다 setView로 today로 튕겨, 주 뷰로 바꿔도 되돌아왔음.
  // 모바일에서 오늘만 보고 싶으면 사용자가 "오늘만"으로 직접 전환.
  const [view, setView] = useState<View>("week");
  const isMobile = useIsMobile();
  const isDark = useIsDark();

  const displayWeekdays = useMemo<Weekday[]>(() => {
    const activeWeekend = data.activeWeekdays.filter(
      (weekday) => weekday === "SAT" || weekday === "SUN",
    );
    return [...CORE_WEEKDAYS, ...activeWeekend];
  }, [data.activeWeekdays]);

  const todayWeekday = useMemo<Weekday | null>(() => {
    if (!currentTerm) return null;
    const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
    const js = kst.getUTCDay();
    const order: Weekday[] = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
    const w = order[js];
    return displayWeekdays.includes(w) ? w : null;
  }, [currentTerm, displayWeekdays, now]);

  const shownDays = useMemo<Weekday[]>(() => {
    if (view === "today" && todayWeekday) return [todayWeekday];
    return displayWeekdays;
  }, [view, todayWeekday, displayWeekdays]);

  const hourStart = data.hourStart;
  const hourEnd = data.hourEnd;
  const hourSpan = hourEnd - hourStart;
  const totalMinutes = hourSpan * 60;
  const minuteOffset = hourStart * 60;
  const gutterPx = isMobile ? GUTTER_PX_MOBILE : GUTTER_PX_DESKTOP;

  const { ref: bodyRef, height: bodyH } = useMeasuredHeight();
  const usableH = Math.max(0, bodyH - BODY_PAD_PX * 2);
  const hourPx = Math.max(FLOOR_HOUR_PX, usableH / hourSpan);
  const bodyContentPx = hourPx * hourSpan + BODY_PAD_PX * 2;

  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const nowMin = kst.getUTCHours() * 60 + kst.getUTCMinutes();
  const nowLabel = `${String(kst.getUTCHours()).padStart(2, "0")}:${String(kst.getUTCMinutes()).padStart(2, "0")}`;
  const nowInRange = nowMin >= minuteOffset && nowMin <= minuteOffset + totalMinutes;
  const nowTop = BODY_PAD_PX + ((nowMin - minuteOffset) / 60) * hourPx;

  const dayColumns = useMemo(
    () =>
      shownDays.map((day) => ({
        day,
        positions: layoutCourseSlots(data.slots.filter((course) => course.slot.weekday === day)),
      })),
    [shownDays, data.slots],
  );
  const firstSlot = useMemo(() => {
    const starts = dayColumns.flatMap(({ positions }) =>
      positions.map(({ course }) => course.slot.startMinute),
    );
    return starts.length ? Math.min(...starts) : minuteOffset;
  }, [dayColumns, minuteOffset]);

  // Changing the view can reposition the grid. The minute clock never moves the user's scroll.
  useEffect(() => {
    if (view === "list" || !bodyH) return;
    bodyRef.current?.scrollTo({
      top: Math.max(0, ((firstSlot - minuteOffset) / 60 - 0.5) * hourPx),
    });
  }, [bodyRef, bodyH, firstSlot, hourPx, minuteOffset, view]);

  const hours = useMemo(() => {
    const list: number[] = [];
    for (let h = hourStart; h <= hourEnd; h++) list.push(h);
    return list;
  }, [hourStart, hourEnd]);

  return (
    <section className={timetableStyles.timetable} aria-label="내 강의 시간표">
      {/* Toggle row */}
      <div className="mb-2 flex items-center justify-between">
        <div className="inline-flex items-center gap-0.5 rounded-lg bg-surface-strong p-0.5">
          <ViewButton active={view === "week"} onClick={() => setView("week")} label="한 주" />
          {currentTerm && (
            <ViewButton
              active={view === "today"}
              onClick={() => setView("today")}
              label="오늘만"
              disabled={!todayWeekday}
            />
          )}
          <ViewButton active={view === "list"} onClick={() => setView("list")} label="목록" />
        </div>
        <Link
          href="/dashboard/calendar"
          className="inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-[12px] wght-560 text-fg-muted transition-colors hover:bg-surface-strong hover:text-fg"
          style={{ letterSpacing: "-0.012em" }}
        >
          캘린더 ›
        </Link>
      </div>

      <div className={timetableStyles.card} hidden={view === "list"}>
        <div
          className={timetableStyles.gridHeader}
          style={{
            gridTemplateColumns: `${gutterPx}px repeat(${shownDays.length}, minmax(0, 1fr))`,
            minHeight: `${HEADER_PX}px`,
          }}
        >
          <div className={timetableStyles.clockHeader}>
            {todayWeekday && (
              <time
                dateTime={nowLabel}
                title="현재 시각 · 한국 시간"
                className={timetableStyles.clock}
              >
                <span className="sr-only">현재 시각 </span>
                {nowLabel}
                <span className="sr-only">, 한국 시간</span>
              </time>
            )}
          </div>
          {shownDays.map((day) => {
            const today = day === todayWeekday;
            return (
              <div key={day} className={timetableStyles.dayHeader} data-today={today}>
                {DAY_LABELS_KO[day]}
                {today && <span className="sr-only">요일, 오늘</span>}
              </div>
            );
          })}
        </div>

        <section
          ref={bodyRef}
          className={timetableStyles.scrollBody}
          aria-label="시간표 시간대"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: The independently scrollable grid supports keyboard scrolling.
          tabIndex={0}
        >
          <div className="relative flex" style={{ height: `${bodyContentPx}px` }}>
            <div aria-hidden className="relative shrink-0" style={{ width: `${gutterPx}px` }}>
              {hours.map((hour) => (
                <span
                  key={hour}
                  className={timetableStyles.hourLabel}
                  style={{ top: `${BODY_PAD_PX + (hour - hourStart) * hourPx}px` }}
                >
                  {String(hour).padStart(2, "0")}:00
                </span>
              ))}
            </div>

            <div
              className="relative grid min-w-0 flex-1"
              style={{ gridTemplateColumns: `repeat(${shownDays.length}, minmax(0, 1fr))` }}
            >
              {hours.map((hour) => (
                <div
                  key={hour}
                  aria-hidden
                  className={timetableStyles.hourLine}
                  style={{ top: `${BODY_PAD_PX + (hour - hourStart) * hourPx}px` }}
                />
              ))}

              {dayColumns.map(({ day, positions }) => (
                <div
                  key={day}
                  className={timetableStyles.dayColumn}
                  data-today={day === todayWeekday}
                >
                  {day === todayWeekday && nowInRange && (
                    <div
                      aria-hidden
                      data-now-line
                      className={timetableStyles.nowLine}
                      style={{ top: `${nowTop}px` }}
                    />
                  )}
                  {positions.map(({ course, lane, laneCount }) => {
                    const { slot } = course;
                    const top = BODY_PAD_PX + ((slot.startMinute - minuteOffset) / 60) * hourPx;
                    const height = ((slot.endMinute - slot.startMinute) / 60) * hourPx;
                    const isNow =
                      day === todayWeekday && nowMin >= slot.startMinute && nowMin < slot.endMinute;
                    const isPast = day === todayWeekday && nowMin >= slot.endMinute;
                    const cellH = Math.max(2, height - 4);
                    const tiny = cellH < 42;
                    const fullTime = cellH >= 66;
                    const accent = courseAccentRgb(course.courseName, course.color);
                    const laneWidth = 100 / laneCount;
                    const inset = isMobile || laneCount > 1 ? 1.5 : 3;
                    const cellStyle: CSSProperties & {
                      "--tt-accent-rgb": string;
                      "--tt-ink": string;
                      "--tt-meta": string;
                    } = {
                      top: `${top + 2}px`,
                      height: `${cellH}px`,
                      left: `calc(${lane * laneWidth}% + ${inset}px)`,
                      width: `calc(${laneWidth}% - ${inset * 2}px)`,
                      backgroundColor: courseScheduleBackground(
                        course.courseName,
                        course.color,
                        isDark,
                      ),
                      "--tt-accent-rgb": `${accent.r} ${accent.g} ${accent.b}`,
                      "--tt-ink": isDark
                        ? "var(--color-fg)"
                        : hexPastelInk(courseHex(course.courseName, course.color)),
                      "--tt-meta": isDark
                        ? "var(--color-fg-muted)"
                        : hexPastelMeta(courseHex(course.courseName, course.color)),
                    };
                    const location = course.location?.trim();
                    return (
                      <button
                        key={`${course.courseId}-${slot.startMinute}-${slot.endMinute}-${lane}`}
                        type="button"
                        onClick={() => onPickCourse(course)}
                        className={`tt-cell ${timetableStyles.cell}`}
                        style={cellStyle}
                        data-current={isNow}
                        data-past={isPast}
                        data-compact={!fullTime || laneCount > 1}
                        data-short={tiny}
                        data-multiline={cellH >= (isMobile ? 66 : 78)}
                        aria-label={`${course.courseName} ${slot.startLabel} - ${slot.endLabel}, ${location || "강의실 미등록"}${isNow ? " (진행 중)" : ""}`}
                        title={`${course.courseName} · ${DAY_LABELS_KO[day]} ${slot.startLabel}–${slot.endLabel}\n${location || "강의실 미등록 · 눌러서 수정"}${course.professor ? ` · ${course.professor}` : ""}`}
                      >
                        <span className={timetableStyles.cellTitle}>{course.courseName}</span>
                        {/* Overlapping lanes are too narrow for more than the name; the rest is one tap away. */}
                        {!tiny && laneCount === 1 && (
                          <span className={timetableStyles.cellLocation}>
                            <MapPin size={11} aria-hidden />
                            <span>{location || "강의실 추가"}</span>
                          </span>
                        )}
                        {fullTime && laneCount === 1 && (
                          <span className={timetableStyles.cellTime}>
                            {slot.startLabel}
                            <span className="hidden sm:inline">–{slot.endLabel}</span>
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
      {view === "list" && (
        <TimetableList
          data={data}
          now={now}
          currentTerm={currentTerm}
          weekdays={displayWeekdays}
          onPickCourse={onPickCourse}
        />
      )}
      <p className={timetableStyles.hint}>
        {view !== "list" && bodyH > 0 && bodyContentPx > bodyH + 1 && (
          <span className={timetableStyles.scrollHint}>스크롤하여 다른 시간대 보기</span>
        )}
        <MapPin size={12} aria-hidden /> 강의를 누르면 강의실과 시간을 수정할 수 있어요
      </p>
    </section>
  );
}

function TimetableList({
  data,
  now,
  currentTerm,
  weekdays,
  onPickCourse,
}: {
  data: ReturnType<typeof buildTimetable>;
  now: Date;
  currentTerm: boolean;
  weekdays: Weekday[];
  onPickCourse: (slot: CourseSlot) => void;
}) {
  return (
    <section className={timetableStyles.agenda} aria-label="요일별 강의 목록">
      {weekdays.map((weekday) => {
        const slots = data.slots
          .filter((slot) => slot.slot.weekday === weekday)
          .sort((a, b) => a.slot.startMinute - b.slot.startMinute);
        const today = currentTerm && isKstToday(weekday, now);
        return (
          <section key={weekday} className={timetableStyles.agendaDay}>
            <h3 className={timetableStyles.agendaDayTitle} data-today={today}>
              {DAY_LABELS_KO[weekday]}요일
              {today && <span>오늘</span>}
              <span className={timetableStyles.dayCount}>{slots.length}개 수업</span>
            </h3>
            {slots.length === 0 ? (
              <p className={timetableStyles.freeDay}>등록된 수업이 없어요</p>
            ) : (
              <ul className={timetableStyles.agendaCourses}>
                {slots.map((slot) => {
                  const accent = courseAccentRgb(slot.courseName, slot.color);
                  const style = {
                    "--tt-accent-rgb": `${accent.r} ${accent.g} ${accent.b}`,
                  } as CSSProperties;
                  return (
                    <li key={`${slot.courseId}-${slot.slot.startMinute}`}>
                      <button
                        type="button"
                        className={timetableStyles.agendaCourse}
                        style={style}
                        onClick={() => onPickCourse(slot)}
                      >
                        <span className={timetableStyles.agendaTime}>
                          <Clock3 size={12} aria-hidden />
                          {slot.slot.startLabel}
                          <span>{slot.slot.endLabel}</span>
                        </span>
                        <span className={timetableStyles.agendaDetails}>
                          <strong>{slot.courseName}</strong>
                          <span className={timetableStyles.agendaLocation}>
                            <MapPin size={13} aria-hidden />
                            {slot.location?.trim() || "강의실 미등록 · 눌러서 추가"}
                          </span>
                          {slot.professor && (
                            <span className={timetableStyles.agendaProfessor}>
                              {slot.professor}
                            </span>
                          )}
                        </span>
                        <ArrowUpRight
                          className={timetableStyles.agendaArrow}
                          size={17}
                          aria-hidden
                        />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </section>
  );
}

function ViewButton({
  active,
  onClick,
  label,
  disabled,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-3 text-xs wght-560 text-fg-muted transition-colors hover:text-fg aria-pressed:bg-bg aria-pressed:text-fg disabled:opacity-50"
    >
      {label}
    </button>
  );
}

/* ─────────────────────────── Empty ─────────────────────────── */

function EmptyTimetableHero({ importHref }: { importHref: string }) {
  return (
    <section className={styles.welcome} aria-labelledby="campus-start-title">
      <div className={styles.welcomeMain}>
        <div className={styles.welcomeCopy}>
          <h2 id="campus-start-title" className={styles.welcomeTitle}>
            내 시간표를
            <br className="hidden sm:block" /> <span>한곳에 모으기</span>
          </h2>
          <p className={styles.welcomeDescription}>
            시간표 이미지를 올리거나 직접 입력해 수업 시간과 강의실을 확인하세요.
          </p>
          <Link href={importHref} className={styles.primaryAction}>
            시간표 등록 시작 <ArrowRight size={17} aria-hidden />
          </Link>
        </div>
        <div className={styles.scheduleArt} aria-hidden="true">
          <div className={styles.paperBack} />
          <div className={styles.paper}>
            <div className={styles.paperHeader}>
              <span>MY WEEK</span>
              <CalendarDays size={17} />
            </div>
            <div className={styles.paperDays}>
              {["MON", "TUE", "WED", "THU", "FRI"].map((day) => (
                <span key={day}>{day[0]}</span>
              ))}
            </div>
            <div className={styles.paperGrid}>
              <span className={styles.paperClass} style={{ gridColumn: "1", gridRow: "1 / 3" }}>
                <BookOpen size={16} />
              </span>
              <span className={styles.paperClass} style={{ gridColumn: "3", gridRow: "2 / 4" }}>
                <FileText size={16} />
              </span>
              <span className={styles.paperClass} style={{ gridColumn: "5", gridRow: "1 / 3" }}>
                <BookOpen size={16} />
              </span>
              <span className={styles.paperClass} style={{ gridColumn: "2", gridRow: "4 / 6" }} />
              <span className={styles.paperClass} style={{ gridColumn: "4", gridRow: "4 / 6" }} />
            </div>
            <div className={styles.paperFooter}>YOUR SEMESTER, CONNECTED.</div>
          </div>
          <span className={styles.paperNote}>
            <Check size={15} /> 내 시간표를 한눈에
          </span>
        </div>
      </div>
      <div className={styles.startSteps}>
        <StartStep
          icon={<FileText size={18} />}
          title="자료에서 공부 시작"
          description="강의자료를 요약과 문제로"
          href="/dashboard/study"
        />
        <StartStep
          icon={<BookOpen size={18} />}
          title="틀린 문제 다시 보기"
          description="쌓인 오답을 과목별로 복습"
          href="/dashboard/review"
        />
      </div>
    </section>
  );
}

function StartStep({
  icon,
  title,
  description,
  href,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  href: string;
}) {
  return (
    <Link href={href} className={styles.startStep}>
      <div className={styles.stepContent}>
        <span className={styles.stepTitle}>
          {icon}
          {title}
        </span>
        <span className={styles.stepDescription}>{description}</span>
      </div>
      <ArrowUpRight className={styles.stepArrow} size={17} aria-hidden />
    </Link>
  );
}
