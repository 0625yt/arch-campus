"use client";

import Link from "next/link";
import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { type ClayLabel, ClayStage } from "@/components/clay-stage/clay-stage";
import ui from "@/components/group.module.css";
import { archButton } from "@/lib/course-arch";
import type { EventView } from "@/lib/data/events";
import type { CourseListItem } from "@/lib/data/materials";
import {
  buildWeek,
  clock,
  type Day,
  dayAhead,
  nextPlan,
  type Plan,
  planLabel,
  planTime,
} from "./day-arch-model";
import styles from "./day-tower.module.css";
import {
  type DayPart,
  dayOfBlock,
  dayParts,
  dayScene,
  keyOfBlock,
  REST,
  weekScene,
} from "./day-tower-model";
import { formatSpan, kstMinuteOfDay } from "./home-model";

type View = "day" | "week";

const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];
const TODAY = "today";

/**
 * The home timetable. A day is a tower of clay and every plan of the day is a block in it, the
 * morning on top. Free time is clear glass. A week is seven such towers.
 */
export function DayTower({
  courses,
  events,
  now,
  currentTerm = true,
  onPickCourse,
}: {
  courses: CourseListItem[];
  events: EventView[];
  now: Date;
  /** Another term has no "today": its week carries no dates, events or finished blocks. */
  currentTerm?: boolean;
  onPickCourse: (course: CourseListItem) => void;
}) {
  const week = useMemo(
    () => buildWeek(courses, events, now, currentTerm),
    [courses, events, now, currentTerm],
  );
  const [view, setView] = useState<View>("day");
  const [dayKey, setDayKey] = useState<string | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  // Time moves the blocks of a busy day along, but never away from the keyboard focus.
  const [held, setHeld] = useState<string | null>(null);
  const root = useRef<HTMLElement>(null);
  const refocus = useRef(false);

  // Once today is over, the screen opens on what comes next. A tap on a day or a block holds it.
  const ahead = pick ? undefined : dayAhead(week, now);
  const day =
    (dayKey === TODAY ? undefined : (week.find((d) => d.key === dayKey) ?? ahead)) ??
    week.find((d) => d.isToday) ??
    week.find((d) => d.plans.length > 0) ??
    week[0];

  // A block picked yesterday must not hide what is on now.
  const todayKey = week.find((d) => d.isToday)?.key;
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the date changes
  useEffect(() => setPick(null), [todayKey]);

  // The day that was pressed in the week is gone from the screen, so its name takes the focus.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when another day opens
  useEffect(() => {
    if (refocus.current)
      root.current
        ?.querySelector<HTMLElement>('[data-strip] [aria-pressed="true"]')
        ?.focus({ preventScroll: true });
    refocus.current = false;
  }, [view, day.key]);

  const minute = kstMinuteOfDay(now);
  const parts = dayParts(day, held);
  const next = nextPlan(day);
  const rest = parts.find((part) => part.stone?.rest)?.stone?.rest;
  // Without a tap, the next plan is the picked one, and it moves on as the day does.
  const picked =
    pick === REST && rest ? null : (day.plans.find((plan) => plan.key === pick) ?? next);
  const pickedKey = picked?.key ?? (rest ? REST : null);

  const scene =
    view === "day"
      ? dayScene(day, parts, day.isToday ? minute : null, pickedKey)
      : weekScene(week, minute);
  const labels: ClayLabel[] =
    view === "day"
      ? parts.map((part) => dayLabel(day, part, pickedKey))
      : week.map((d) => ({
          id: d.key,
          at: "top",
          on: d.isToday,
          name: `${dateLabel(d, currentTerm)}, ${weekLabel(d)}`,
          content: (
            <span className={styles.weekDay}>
              {WEEKDAY[d.weekday]}
              {currentTerm && <b>{d.day}</b>}
            </span>
          ),
        }));

  const show = (to: View, key: string) => {
    refocus.current = view === "week" && to === "day";
    setView(to);
    // Today stays "today" when midnight passes.
    setDayKey(week.find((d) => d.key === key)?.isToday ? TODAY : key);
    setHeld(null);
    if (key !== day.key) setPick(null);
  };
  const onBlock = (id: string) => {
    if (view === "week") return show("day", dayOfBlock(id));
    const key = keyOfBlock(id);
    if (key !== REST && !day.plans.some((plan) => plan.key === key)) return;
    setPick(key);
    // The day that opened by itself stays once it is touched.
    if (day === ahead) setDayKey(day.key);
  };

  return (
    <section
      ref={root}
      className={styles.timetable}
      data-view={view}
      aria-label={currentTerm ? "이번 주 시간표" : "시간표"}
    >
      <div className={styles.head}>
        <h2>
          {view === "day"
            ? dayTitle(day, currentTerm, week[week.indexOf(day) - 1]?.isToday)
            : currentTerm
              ? "이번 주"
              : "한 주"}
        </h2>
        {/* biome-ignore lint/a11y/useSemanticElements: a fieldset would bring its own box */}
        <div className={styles.range} role="group" aria-label="보는 범위">
          {(["day", "week"] as const).map((to) => (
            <button
              key={to}
              type="button"
              aria-pressed={view === to}
              onClick={() => view !== to && show(to, day.key)}
            >
              {to === "day" ? "하루" : "한 주"}
            </button>
          ))}
        </div>
      </div>

      {view === "day" && (
        <div className={styles.days} data-strip>
          {week.map((d) => (
            <button
              key={d.key}
              type="button"
              aria-current={d.isToday ? "date" : undefined}
              aria-pressed={d.key === day.key}
              aria-label={dateLabel(d, currentTerm)}
              onClick={() => show("day", d.key)}
            >
              {WEEKDAY[d.weekday]}
              {currentTerm && <b>{d.day}</b>}
            </button>
          ))}
        </div>
      )}

      {/* biome-ignore lint/a11y/noStaticElementInteractions: only follows where the focus is */}
      <div
        className={styles.picture}
        style={{ "--rows": Math.max(4, parts.length) } as CSSProperties}
        onFocus={(event) => {
          const id = (event.target as HTMLElement).closest<HTMLElement>("[data-block]")?.dataset
            .block;
          if (id && view === "day") setHeld(keyOfBlock(id));
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setHeld(null);
        }}
      >
        <ClayStage
          className={styles.stage}
          scene={scene}
          labels={labels}
          onPick={onBlock}
          label={view === "day" ? "하루 일정" : "한 주"}
        />
      </div>

      {view === "day" ? (
        <div className={styles.say}>
          {picked ? (
            <Picked
              plan={picked}
              isToday={day.isToday}
              todayDone={!dayKey && day === ahead}
              now={now}
              course={courses.find((c) => c.id === picked.courseId)}
              onPickCourse={onPickCourse}
            />
          ) : rest ? (
            <PlanList plans={rest} />
          ) : (
            <FreeDay tomorrow={day.isToday ? week[week.indexOf(day) + 1]?.plans[0] : undefined} />
          )}
        </div>
      ) : (
        <ol className={styles.week} aria-label="요일별 일정">
          {week.map((d) => (
            <li key={d.key}>
              <button
                type="button"
                aria-current={d.isToday ? "date" : undefined}
                aria-label={`${dateLabel(d, currentTerm)} 일정 보기`}
                onClick={() => show("day", d.key)}
              >
                <b>
                  {WEEKDAY[d.weekday]}
                  {currentTerm && ` ${d.day}`}
                </b>
                <span>
                  {d.plans.length ? d.plans.map((plan) => plan.name).join(", ") : "비었어요"}
                </span>
                <small>{dayHours(d)}</small>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function dayLabel(day: Day, part: DayPart, picked: string | null): ClayLabel {
  const id = `${day.key}/${part.key}`;
  if (part.gap)
    return {
      id,
      at: "side",
      plain: true,
      content: (
        <span className={styles.free}>빈 시간 {formatSpan(part.gap.end - part.gap.start)}</span>
      ),
    };
  const { plan, rest } = part.stone;
  return {
    id,
    at: "side",
    on: part.key === picked,
    name: plan ? planLabel(plan) : `나머지 일정 ${rest?.length}개 보기`,
    content: (
      <span className={styles.name} data-past={plan?.past || undefined}>
        <b>{plan ? plan.name : `나머지 ${rest?.length}개`}</b>
        {plan && (
          <small>
            {plan.allDay ? "종일" : `${clock(plan.start)}${plan.due ? "까지" : ""}`}
            {plan.clash && " 겹침"}
          </small>
        )}
      </span>
    ),
  };
}

const dateLabel = (day: Day, dated: boolean) =>
  `${dated ? `${day.month}월 ${day.day}일 ` : ""}${WEEKDAY[day.weekday]}요일`;

const weekLabel = (day: Day) =>
  day.plans.length ? day.plans.map((plan) => plan.name).join(", ") : "비었어요";

/** When a day begins and ends, for a look at the whole week. */
function dayHours(day: Day): string {
  const timed = day.plans.filter((plan) => !plan.allDay && !plan.due);
  if (!timed.length) return "";
  const end = Math.max(...timed.map((plan) => Math.max(plan.end, plan.start)));
  return `${clock(timed[0].start)}~${clock(end).replace("다음 날 ", "")}`;
}

function dayTitle(day: Day, dated: boolean, isTomorrow = false): string {
  const count = day.plans.length;
  const name = day.isToday ? "오늘" : isTomorrow ? "내일" : `${WEEKDAY[day.weekday]}요일`;
  if (!count) return `${name}은 비었어요`;
  if (!dated) return `${name} 수업 ${count}개`;
  if (!day.isToday) return `${name} 일정 ${count}개`;
  const left = day.plans.filter((plan) => !plan.past).length;
  return left ? `오늘 ${left}개 남았어요` : "오늘 일정이 끝났어요";
}

function PlanList({ plans }: { plans: Plan[] }) {
  return (
    <ul className={styles.rest}>
      {plans.map((plan) => (
        <li key={plan.key}>
          <Link href={plan.href}>
            <span>{plan.allDay ? "종일" : clock(plan.start)}</span>
            {plan.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function FreeDay({ tomorrow }: { tomorrow?: Plan }) {
  return (
    <>
      <h3>쉬는 날</h3>
      <p>
        {tomorrow
          ? `내일은 ${tomorrow.allDay ? "" : `${clock(tomorrow.start)} `}${tomorrow.name}부터 있어요`
          : "일정을 적으면 첫 블록이 놓여요"}
      </p>
    </>
  );
}

function Picked({
  plan,
  isToday,
  todayDone,
  now,
  course,
  onPickCourse,
}: {
  plan: Plan;
  isToday: boolean;
  todayDone: boolean;
  now: Date;
  course?: CourseListItem;
  onPickCourse: (course: CourseListItem) => void;
}) {
  const study = `/dashboard/study/${encodeURIComponent(plan.courseId ?? "")}`;
  let main: { label: string; href: string } = { label: "일정 보기", href: plan.href };
  let more: ReactNode = null;
  if (plan.kind === "class") {
    main =
      plan.current || plan.past
        ? { label: plan.current ? "녹음 올리기" : "녹음과 자료", href: `${study}/lectures` }
        : { label: "과목 자료", href: study };
    if (plan.current)
      more = (
        <Link href={study} className={ui.quiet}>
          과목 자료
        </Link>
      );
    else if (isToday && !plan.past)
      more = (
        <Link href={`${study}/lectures`} className={ui.quiet}>
          녹음 준비
        </Link>
      );
  }
  return (
    <>
      {/* Only the name is live: the countdown below changes every minute. */}
      <h3 aria-live="polite">{plan.name}</h3>
      <p>
        {planTime(plan)}
        {plan.place && <span>{plan.place}</span>}
      </p>
      {plan.clash && (
        <p className={styles.clash}>
          {plan.clash.name} 일정과 {formatSpan(plan.clash.minutes)} 겹쳐요
        </p>
      )}
      {todayDone ? (
        <p className={styles.left}>오늘 일정은 끝났어요</p>
      ) : (
        isToday && !plan.allDay && <TimeLeft plan={plan} minute={kstMinuteOfDay(now)} />
      )}
      <div className={styles.actions}>
        <Link href={main.href} className={ui.stone} style={archButton(plan.tone) as CSSProperties}>
          {main.label}
        </Link>
        {more}
        {plan.kind === "class" && course && (
          <button type="button" className={ui.quiet} onClick={() => onPickCourse(course)}>
            수업 정보
          </button>
        )}
      </div>
    </>
  );
}

/** The one large number of the screen: how long until it starts, ends or is due. */
function TimeLeft({ plan, minute }: { plan: Plan; minute: number }) {
  if (plan.past) return <p className={styles.left}>{plan.due ? "마감이 지났어요" : "끝났어요"}</p>;
  if (plan.current && plan.end <= plan.start) return <p className={styles.left}>지금이에요</p>;
  const left = plan.current ? plan.end - minute : plan.start - minute;
  const hours = Math.floor(left / 60);
  const minutes = left % 60;
  return (
    <p className={styles.count}>
      {hours > 0 && (
        <>
          <b>{hours}</b>시간{" "}
        </>
      )}
      {(minutes > 0 || hours === 0) && (
        <>
          <b>{minutes}</b>분{" "}
        </>
      )}
      {plan.current ? "남았어요" : plan.due ? "뒤 마감" : "뒤 시작"}
    </p>
  );
}
