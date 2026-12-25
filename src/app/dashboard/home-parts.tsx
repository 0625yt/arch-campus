import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { courseHex } from "@/lib/course-palette";
import { calendarDayHref } from "@/lib/format-event";
import { kstDateKey, kstDateKeyToIso, kstParts } from "@/lib/kst";
import { cn } from "@/lib/utils";
import styles from "./home.module.css";

const WEEKDAY_KO = ["일", "월", "화", "수", "목", "금", "토"];
const DAY_MS = 86_400_000;

/** A course's own icon: its first letter on its colour. */
export function CourseTile({
  name,
  color,
  large = false,
}: {
  name: string;
  color?: string | null;
  large?: boolean;
}) {
  return (
    <span
      className={styles.tile}
      data-course=""
      data-size={large ? "large" : undefined}
      style={{ "--c": courseHex(name, color) } as CSSProperties}
      aria-hidden="true"
    >
      {name.trim().charAt(0)}
    </span>
  );
}

export function GlyphTile({ children, large = false }: { children: ReactNode; large?: boolean }) {
  return (
    <span className={styles.tile} data-size={large ? "large" : undefined} aria-hidden="true">
      {children}
    </span>
  );
}

export function Chevron() {
  return <ChevronRight size={16} strokeWidth={2.2} aria-hidden="true" />;
}

/** Today's date with the week around it; each day opens in the calendar. */
export function DayHeader({
  now,
  weekOnlyWide = false,
  children,
}: {
  now: Date;
  /** The timetable below already carries this week's dates on smaller screens. */
  weekOnlyWide?: boolean;
  children?: ReactNode;
}) {
  const noon = new Date(kstDateKeyToIso(kstDateKey(now), "12:00")).getTime();
  const today = kstParts(now);
  const days = WEEKDAY_KO.map((name, i) => {
    const date = new Date(noon + (i - today.weekday) * DAY_MS);
    return { name, date, day: kstParts(date).day, month: kstParts(date).month };
  });
  return (
    <header>
      <h1 className={styles.title}>
        {today.month}월 {today.day}일 <span>{WEEKDAY_KO[today.weekday]}요일</span>
      </h1>
      <ul className={cn(styles.week, weekOnlyWide && styles.weekWide)} aria-label="이번 주">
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
      {children}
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
      <ul className={cn(styles.group, styles.compact)}>
        {links.map((link) => (
          <li key={link.label}>
            <Link href={link.href} className={styles.row}>
              <GlyphTile>{link.icon}</GlyphTile>
              <span className={styles.rowTitle}>{link.label}</span>
              <span className={styles.rowEnd}>
                <Chevron />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
