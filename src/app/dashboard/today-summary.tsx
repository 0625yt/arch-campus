import { ArrowUpRight, BookOpen, CalendarDays, ListChecks } from "lucide-react";
import Link from "next/link";
import type { EventView } from "@/lib/data/events";
import type { CourseListItem } from "@/lib/data/materials";
import type { SafetySignal } from "@/lib/data/semester-safety";
import { calendarDayHref, formatEventLabel, studyTargetTime } from "@/lib/format-event";
import { kstDateKey, kstParts, kstTimeLabel } from "@/lib/kst";

const todayLabel = new Intl.DateTimeFormat("ko-KR", {
  month: "long",
  day: "numeric",
  weekday: "short",
  timeZone: "Asia/Seoul",
});

/**
 * Home's first block: what to do today and the next deadline, above the
 * timetable. /dashboard/today stays as the full view behind "전체 보기".
 */
export function TodaySummary({
  signals,
  events,
  courses,
  now,
}: {
  signals: SafetySignal[];
  events: EventView[];
  courses: CourseListItem[];
  now: Date;
}) {
  const signal = signals[0];
  const event = events[0];
  const semesterCourses = courses.filter((course) => course.category === "semester");
  const materialCount = semesterCourses.reduce((count, course) => count + course.materialCount, 0);
  const eventTime = event ? studyTargetTime(event) : null;
  const eventDate = eventTime ? kstParts(eventTime) : null;
  const todayKey = kstDateKey(now);
  const eventKey = eventTime ? kstDateKey(eventTime) : null;
  const ongoing = eventKey !== null && eventKey < todayKey;

  return (
    <section aria-labelledby="home-today-title">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 id="home-today-title" className="text-sm wght-700 text-fg">
          오늘 할 일
          <span className="ml-2 wght-500 text-fg-muted tabular-nums">{todayLabel.format(now)}</span>
        </h2>
        <Link
          href="/dashboard/today"
          className="-mr-2 inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-[13px] wght-560 text-accent hover:underline"
        >
          전체 보기 <ArrowUpRight aria-hidden size={14} />
        </Link>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
        <SummaryCard
          href={signal?.href ?? "/dashboard/today"}
          label={signal?.label ?? "오늘의 우선순위"}
          icon={ListChecks}
          title={signal?.title ?? "지금 확인할 일이 없어요"}
          detail={signal ? `${signal.reason} · ${signal.cta}` : "예정 일정과 공부 계획 보기"}
          urgent={signal?.tone === "urgent"}
        />
        <SummaryCard
          href={
            eventTime
              ? calendarDayHref(ongoing ? now : eventTime)
              : "/dashboard/calendar/import?kind=syllabus"
          }
          label="다가오는 일정"
          icon={CalendarDays}
          title={event ? formatEventLabel(event) : "예정 일정이 없어요"}
          detail={
            event && eventDate && eventTime
              ? ongoing
                ? "진행 중"
                : `${eventKey === todayKey ? "오늘" : `${eventDate.month}월 ${eventDate.day}일`} · ${event.allDay ? "종일" : kstTimeLabel(eventTime)}`
              : "강의계획서에서 일정 가져오기"
          }
        />
        <SummaryCard
          className="hidden sm:flex"
          href="/dashboard/study"
          label="과목 자료"
          icon={BookOpen}
          title={
            semesterCourses.length > 0 ? `등록 과목 ${semesterCourses.length}개` : "공부 공간 열기"
          }
          detail={
            semesterCourses.length > 0
              ? `저장한 자료 ${materialCount}개`
              : "과목별로 자료와 문제 정리하기"
          }
        />
      </div>
    </section>
  );
}

function SummaryCard({
  href,
  label,
  icon: Icon,
  title,
  detail,
  urgent,
  className = "flex",
}: {
  className?: string;
  href: string;
  label: string;
  icon: typeof ListChecks;
  title: string;
  detail: string;
  urgent?: boolean;
}) {
  return (
    <Link
      href={href}
      className={`group ${className} min-w-0 items-start gap-2.5 glass-card rounded-[18px] px-3 py-3 transition-shadow hover:shadow-[var(--glass-shadow),0_18px_34px_-18px_rgb(30_41_82/20%)] sm:gap-3 sm:px-4`}
    >
      <Icon
        aria-hidden
        size={17}
        className={`mt-0.5 shrink-0 ${urgent ? "text-urgent-strong" : "text-accent"}`}
      />
      <div className="min-w-0 flex-1">
        <p className="text-xs wght-620 leading-5 text-fg-muted">{label}</p>
        <p
          className="line-clamp-2 break-keep text-sm wght-700 leading-5 text-fg sm:line-clamp-1"
          title={title}
        >
          {title}
        </p>
        <p
          className="mt-0.5 line-clamp-2 break-keep text-xs leading-5 text-fg-muted tabular-nums sm:line-clamp-1"
          title={detail}
        >
          {detail}
        </p>
      </div>
      <ArrowUpRight
        aria-hidden
        size={15}
        className="mt-0.5 hidden shrink-0 text-fg-muted group-hover:text-accent sm:block"
      />
    </Link>
  );
}
