import { ArrowUpRight, CalendarDays, Check, ChevronRight, MapPin } from "lucide-react";
import Link from "next/link";
import { AppleShell } from "@/components/apple-shell";
import { StudyWorkspacePanel } from "@/components/study-workspace";
import type { EventView } from "@/lib/data/events";
import type { SafetySignal } from "@/lib/data/semester-safety";
import { calendarDayHref, formatEventLabel, studyTargetTime } from "@/lib/format-event";
import { kstDateKey, kstTimeLabel } from "@/lib/kst";
import s from "./today.module.css";

const dateLabel = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "long",
  day: "numeric",
  weekday: "short",
});

export function TodayOverview({
  signals,
  events,
  now = new Date(),
}: {
  signals: SafetySignal[];
  events: EventView[];
  now?: Date;
}) {
  return (
    <AppleShell width="wide">
      <nav aria-label="페이지 경로" className={s.breadcrumb}>
        <Link href="/dashboard">내 캠퍼스</Link>
        <ChevronRight size={13} aria-hidden />
        <span aria-current="page">오늘 할 일</span>
      </nav>
      <header className={s.heading}>
        <time dateTime={kstDateKey(now)}>{dateLabel.format(now)}</time>
        <h1>오늘의 우선순위</h1>
      </header>
      <div className={s.overview}>
        <section aria-labelledby="priority-title">
          <div className={s.sectionHeading}>
            <h2 id="priority-title">지금 확인할 일</h2>
            {signals.length > 0 && <span>{signals.length}개</span>}
          </div>
          {signals.length ? (
            <ol className={s.signals}>
              {signals.map((signal) => (
                <li key={signal.id}>
                  <Link href={signal.href} className={s.signal} data-tone={signal.tone}>
                    <div className="min-w-0">
                      <span className={s.signalLabel}>{signal.label}</span>
                      <h3>{signal.title}</h3>
                      <p>{signal.reason}</p>
                      {signal.evidence && <p className="line-clamp-3">{signal.evidence}</p>}
                    </div>
                    <span className={s.cta}>
                      {signal.cta} <ArrowUpRight size={15} aria-hidden />
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          ) : (
            <div className={s.empty}>
              <Check size={22} aria-hidden />
              <h3>지금 확인할 우선순위가 없어요</h3>
              <Link href="/dashboard/study">
                내 과목에서 공부 이어가기 <ArrowUpRight size={15} aria-hidden />
              </Link>
            </div>
          )}
        </section>
        <section aria-labelledby="upcoming-title">
          <div className={s.sectionHeading}>
            <h2 id="upcoming-title">다가오는 일정</h2>
            <Link href="/dashboard/calendar">
              전체 일정 <ArrowUpRight size={14} aria-hidden />
            </Link>
          </div>
          {events.length ? (
            <ul className={s.events}>
              {events.map((event) => (
                <UpcomingEvent key={event.id} event={event} now={now} />
              ))}
            </ul>
          ) : (
            <div className={s.empty}>
              <CalendarDays size={22} aria-hidden />
              <h3>예정 일정이 없어요</h3>
              <Link href="/dashboard/calendar/import?kind=syllabus">
                강의계획서에서 일정 가져오기 <ArrowUpRight size={14} aria-hidden />
              </Link>
            </div>
          )}
        </section>
      </div>
      <StudyWorkspacePanel compact />
    </AppleShell>
  );
}

function UpcomingEvent({ event, now }: { event: EventView; now: Date }) {
  const when = studyTargetTime(event);
  const hasEarlierDate = kstDateKey(when) < kstDateKey(now);
  return (
    <li>
      <Link href={calendarDayHref(hasEarlierDate ? now : when)}>
        <div>
          <time dateTime={when} className={s.eventTime}>
            {hasEarlierDate
              ? "진행 중"
              : `${dateLabel.format(new Date(when))} · ${event.allDay ? "종일" : kstTimeLabel(when)}`}
          </time>
          <h3>{formatEventLabel(event)}</h3>
          {event.location && (
            <p>
              <MapPin size={13} aria-hidden /> {event.location}
            </p>
          )}
        </div>
        <ArrowUpRight size={15} aria-hidden />
      </Link>
    </li>
  );
}
