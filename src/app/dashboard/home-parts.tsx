import Link from "next/link";
import type { ReactNode } from "react";
import { Chevron, GlyphTile } from "@/components/group";
import ui from "@/components/group.module.css";
import { calendarDayHref } from "@/lib/format-event";
import { kstDateKey, kstDateKeyToIso, kstParts } from "@/lib/kst";
import { cn } from "@/lib/utils";
import styles from "./home.module.css";

const WEEKDAY_KO = ["일", "월", "화", "수", "목", "금", "토"];
const DAY_MS = 86_400_000;

/** Today's date with the week around it; each day opens in the calendar. */
export function DayHeader({
  now,
  timetableBelow = false,
}: {
  now: Date;
  /** The timetable already carries this week's dates, and on small screens today's too. */
  timetableBelow?: boolean;
}) {
  const noon = new Date(kstDateKeyToIso(kstDateKey(now), "12:00")).getTime();
  const today = kstParts(now);
  const days = WEEKDAY_KO.map((name, i) => {
    const date = new Date(noon + (i - today.weekday) * DAY_MS);
    return { name, date, day: kstParts(date).day, month: kstParts(date).month };
  });
  return (
    <header className={timetableBelow ? "max-lg:sr-only" : undefined}>
      <h1 className={styles.title}>
        {today.month}월 {today.day}일 <span>{WEEKDAY_KO[today.weekday]}요일</span>
      </h1>
      {!timetableBelow && (
        <ul className={styles.week} aria-label="이번 주">
          {days.map(({ name, date, day, month }, i) => (
            <li key={name}>
              <Link
                href={calendarDayHref(date)}
                className={styles.day}
                data-off={i === 0 || i === 6 || undefined}
                aria-current={i === today.weekday ? "date" : undefined}
                aria-label={`${month}월 ${day}일 ${name}요일 일정`}
              >
                <span className={styles.dayName}>{name}</span>
                <span className={styles.dayNumber}>{day}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </header>
  );
}

/** Plain links to the pages that hang off the home. */
export function HomeLinks({
  links,
}: {
  links: Array<{ href: string; label: string; icon: ReactNode }>;
}) {
  return (
    <nav aria-label="홈 바로가기">
      <ul className={cn(ui.group, ui.compact)}>
        {links.map((link) => (
          <li key={link.label}>
            <Link href={link.href} className={ui.row}>
              <GlyphTile>{link.icon}</GlyphTile>
              <span className={ui.rowTitle}>{link.label}</span>
              <span className={ui.rowEnd}>
                <Chevron />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
