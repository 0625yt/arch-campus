"use client";

import Link from "next/link";
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import ui from "@/components/group.module.css";
import { ARCH_INKS, archButton, dayShadow, dayStone } from "@/lib/course-arch";
import type { EventView } from "@/lib/data/events";
import type { CourseListItem } from "@/lib/data/materials";
import { cn } from "@/lib/utils";
import places from "./arch-stones.json";
import styles from "./day-arch.module.css";
import {
  buildWeek,
  clock,
  type Day,
  dayAhead,
  fitName,
  nextPlan,
  type Plan,
  planLabel,
  planTime,
  type Stone,
  stonesOf,
} from "./day-arch-model";
import { formatSpan, kstMinuteOfDay } from "./home-model";

type View = "day" | "week";
type Layout = (typeof places)["1"];

const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];
const REST = "rest";
const TODAY = "today";
/** Width of the square picture on a phone, in pixels. Text is set for it and scales with the picture. */
const DAY_WIDTH = 540;
const WEEK_WIDTH = 200;
/** Names this small may also use the rounded edge above and below. */
const WEEK_ROOM = 1.1;

const layoutOf = (stones: number) =>
  (places as unknown as Record<string, Layout>)[String(Math.max(1, stones))];
const percent = (share: number) => `${(share * 100).toFixed(2)}%`;
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The home timetable. A day is one clay arch and every plan of the day is a stone in it, from the
 * left foot over the top to the right foot. A week is seven such arches.
 */
export function DayArch({
  courses,
  events,
  now,
  currentTerm = true,
  onPickCourse,
}: {
  courses: CourseListItem[];
  events: EventView[];
  now: Date;
  /** Another term has no "today": its week carries no dates, events or finished stones. */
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
  /** An arch that grew out of the week is already built, so its stones do not drop again. */
  const [grown, setGrown] = useState(false);
  const root = useRef<HTMLElement>(null);
  const refocus = useRef(false);
  const grow = useRef<{ from: DOMRect; to: View } | null>(null);

  // Once today is over, the screen opens on what comes next. A tap on a day or a stone holds it.
  const ahead = pick ? undefined : dayAhead(week, now);
  const day =
    (dayKey === TODAY ? undefined : (week.find((d) => d.key === dayKey) ?? ahead)) ??
    week.find((d) => d.isToday) ??
    week.find((d) => d.plans.length > 0) ??
    week[0];

  // A stone picked yesterday must not hide what is on now.
  const todayKey = week.find((d) => d.isToday)?.key;
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the date changes
  useEffect(() => setPick(null), [todayKey]);

  useWarmPictures(week);

  // The arch you tap in the week grows into the day, and shrinks back.
  useLayoutEffect(() => {
    // The arch that was pressed is gone from the screen, so its day in the strip takes the focus.
    if (refocus.current)
      root.current
        ?.querySelector<HTMLElement>(`[data-strip] [aria-pressed="true"]`)
        ?.focus({ preventScroll: true });
    refocus.current = false;
    const move = grow.current;
    grow.current = null;
    if (!move || view !== move.to) return;
    const arch = root.current?.querySelector<HTMLElement>(archSelector(view, day.key));
    if (!arch) return;
    const to = arch.getBoundingClientRect();
    if (!to.width) return;
    const { left, top, width } = move.from;
    arch.style.zIndex = "3";
    arch
      .animate(
        [
          {
            transformOrigin: "0 0",
            transform: `translate(${left - to.left}px, ${top - to.top}px) scale(${width / to.width})`,
          },
          { transformOrigin: "0 0", transform: "none" },
        ],
        { duration: 460, easing: "cubic-bezier(0.3, 1.12, 0.4, 1)" },
      )
      .finished.catch(() => {})
      .then(() => {
        arch.style.zIndex = "";
      });
  }, [view, day.key]);

  const show = (to: View, key: string) => {
    const from = root.current
      ?.querySelector(archSelector(view, view === "day" ? day.key : key))
      ?.getBoundingClientRect();
    if (to !== view && from?.width && !reducedMotion()) grow.current = { from, to };
    setGrown(to !== view);
    setView(to);
    // Today stays "today" when midnight passes.
    setDayKey(week.find((d) => d.key === key)?.isToday ? TODAY : key);
    refocus.current = view === "week" && Boolean(document.activeElement?.closest("[data-arch]"));
    if (key !== day.key) setPick(null);
  };

  return (
    <section
      ref={root}
      className={styles.timetable}
      data-view={view}
      data-grown={grown || undefined}
      aria-label={currentTerm ? "이번 주 시간표" : "시간표"}
    >
      <div className={styles.day}>
        <div className={styles.head}>
          <h2>
            <span className={styles.dayTitle}>
              {dayTitle(day, currentTerm, week[week.indexOf(day) - 1]?.isToday)}
            </span>
            <span className={styles.weekTitle}>{currentTerm ? "이번 주" : "한 주"}</span>
          </h2>
          {/* biome-ignore lint/a11y/useSemanticElements: a fieldset would bring its own box */}
          <div className={styles.range} role="group" aria-label="보는 범위">
            <button
              type="button"
              aria-pressed={view === "day"}
              onClick={() => view !== "day" && show("day", day.key)}
            >
              하루
            </button>
            <button
              type="button"
              aria-pressed={view === "week"}
              onClick={() => view !== "week" && show("week", day.key)}
            >
              한 주
            </button>
          </div>
        </div>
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
        <OneDay
          key={day.key}
          day={day}
          tomorrow={day.isToday ? week[week.indexOf(day) + 1]?.plans[0] : undefined}
          todayDone={!dayKey && day === ahead}
          pick={pick}
          onPick={(key) => {
            setPick(key);
            // The day that opened by itself stays once it is touched.
            if (day === ahead) setDayKey(day.key);
          }}
          now={now}
          courses={courses}
          onPickCourse={onPickCourse}
        />
      </div>
      <ol className={styles.week} aria-label="한 주 아치">
        {week.map((d) => (
          <li key={d.key}>
            <button
              type="button"
              className={styles.small}
              data-arch={d.key}
              aria-current={d.isToday ? "date" : undefined}
              aria-pressed={d.key === day.key}
              aria-label={`${dateLabel(d, currentTerm)}, ${weekLabel(d)}`}
              onClick={() => show("day", d.key)}
            >
              <WeekArch day={d} dated={currentTerm} />
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * Fetches the small week pictures and tomorrow's arch once the screen is quiet. The other days load
 * when they are opened: warming all of them costs a phone over a hundred files.
 */
function useWarmPictures(week: Day[]) {
  const sources = useMemo(() => {
    const today = week.findIndex((day) => day.isToday);
    const paths = week.flatMap((day, index) => {
      const stones = stonesOf(day);
      const count = Math.max(1, stones.length);
      return (today >= 0 && index === today + 1 ? [true, false] : [true]).flatMap((small) => [
        dayShadow(count, small),
        ...stones.flatMap(({ plan }, i) =>
          plan?.past ? [] : [dayStone(count, i, plan?.tone ?? "rest", small)],
        ),
      ]);
    });
    return [...new Set(paths)].join(" ");
  }, [week]);
  useEffect(() => {
    if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
    const timer = setTimeout(() => {
      for (const source of sources.split(" ")) new Image().src = source;
    }, 1500);
    return () => clearTimeout(timer);
  }, [sources]);
}

const archSelector = (view: View, key: string) =>
  view === "day" ? "[data-day-arch]" : `[data-arch="${key}"]`;

const dateLabel = (day: Day, dated: boolean) =>
  `${dated ? `${day.month}월 ${day.day}일 ` : ""}${WEEKDAY[day.weekday]}요일`;

const weekLabel = (day: Day) =>
  day.plans.length ? day.plans.map((plan) => plan.name).join(", ") : "비었어요";

function dayTitle(day: Day, dated: boolean, isTomorrow = false): string {
  const count = day.plans.length;
  const name = day.isToday ? "오늘" : isTomorrow ? "내일" : `${WEEKDAY[day.weekday]}요일`;
  if (!count) return `${name}은 비었어요`;
  if (!dated) return `${name} 수업 ${count}개`;
  if (!day.isToday) return `${name} 일정 ${count}개`;
  const left = day.plans.filter((plan) => !plan.past).length;
  return left ? `오늘 ${left}개 남았어요` : "오늘 일정이 끝났어요";
}

function OneDay({
  day,
  tomorrow,
  todayDone,
  pick,
  onPick,
  now,
  courses,
  onPickCourse,
}: {
  day: Day;
  /** The first plan of the next day, for a today without any. */
  tomorrow?: Plan;
  /** This day is on screen because today is over. */
  todayDone: boolean;
  pick: string | null;
  onPick: (key: string) => void;
  now: Date;
  courses: CourseListItem[];
  onPickCourse: (course: CourseListItem) => void;
}) {
  // Time moves the stones of a busy day along, but never away from the keyboard focus.
  const [held, setHeld] = useState<string | null>(null);
  const stones = stonesOf(day, held);
  const layout = layoutOf(stones.length);
  const next = nextPlan(day);
  const rest = stones.find((stone) => stone.rest)?.rest;
  // Without a tap, the next plan is the picked one, and it moves on as the day does.
  const picked =
    pick === REST && rest ? null : (day.plans.find((plan) => plan.key === pick) ?? next);

  return (
    <>
      <div className={styles.stage} style={boxStyle(layout)}>
        <div className={styles.arch} data-day-arch>
          {/* biome-ignore lint/performance/noImgElement: a layer of the picture, sized by CSS */}
          <img className={styles.shadow} src={dayShadow(Math.max(1, stones.length))} alt="" />
          {stones.length === 0 && <Clay count={1} index={0} plain layout={layout} />}
          {stones.map((stone, i) => {
            const key = stone.plan?.key ?? REST;
            const { plan } = stone;
            const [x, y] = layout.stones[i].face;
            return (
              <div
                key={key}
                className={styles.stone}
                data-clash={plan?.clash?.later ? "" : undefined}
                style={{ "--i": i, "--x": percent(x), "--y": percent(y) } as CSSProperties}
              >
                <Clay count={stones.length} index={i} stone={stone} layout={layout} />
                <button
                  type="button"
                  className={styles.face}
                  style={faceStyle(layout, i, stone)}
                  data-past={plan?.past || undefined}
                  data-next={(day.isToday && plan && plan === next) || undefined}
                  aria-pressed={plan ? plan === picked : !picked}
                  onFocus={() => setHeld(key)}
                  onBlur={(event) => {
                    const arch = event.currentTarget.closest("[data-day-arch]");
                    if (!arch?.contains(event.relatedTarget)) setHeld(null);
                  }}
                  aria-label={plan ? planLabel(plan) : `나머지 일정 ${stone.rest?.length}개 보기`}
                  onClick={(event) => {
                    onPick(key);
                    hop(event.currentTarget.parentElement, x);
                  }}
                >
                  <FaceText stone={stone} face={layout.stones[i]} isNext={plan === next} />
                </button>
              </div>
            );
          })}
        </div>
      </div>
      <div className={styles.say}>
        {picked ? (
          <Picked
            plan={picked}
            isToday={day.isToday}
            todayDone={todayDone}
            now={now}
            course={courses.find((c) => c.id === picked.courseId)}
            onPickCourse={onPickCourse}
          />
        ) : rest ? (
          <ul className={styles.rest}>
            {rest.map((plan) => (
              <li key={plan.key}>
                <Link href={plan.href}>
                  <span>{plan.allDay ? "종일" : clock(plan.start)}</span>
                  {plan.name}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <>
            <h3>쉬는 날</h3>
            <p>
              {tomorrow
                ? `내일은 ${tomorrow.allDay ? "" : `${clock(tomorrow.start)} `}${tomorrow.name}부터 있어요`
                : "일정을 적으면 첫 돌이 놓여요"}
            </p>
          </>
        )}
      </div>
    </>
  );
}

/** The time and name on a stone. The button's label says the same in full. */
function FaceText({
  stone,
  face,
  isNext,
}: {
  stone: Stone;
  face: { room: number[] };
  isNext: boolean;
}) {
  const { plan } = stone;
  const width = face.room[0] * DAY_WIDTH;
  const height = face.room[1] * DAY_WIDTH;
  const name = plan ? plan.name : `나머지 ${stone.rest?.length}개`;
  const size = { max: isNext ? 23 : 20, min: 12.5 };
  const beside = fitName(name, { width, height: plan ? height - 18 : height }, size);
  // The name matters more than the time, which is under the arch as well.
  const alone = beside.whole ? null : fitName(name, { width, height }, { ...size, min: 11.5 });
  const { lines, size: fitted } = alone?.whole ? alone : beside;
  return (
    <>
      {plan && !alone?.whole && (
        <time>
          {plan.allDay ? "종일" : clock(plan.start)}
          {plan.clash && " 겹침"}
        </time>
      )}
      <Name lines={lines} size={fitted} width={DAY_WIDTH} />
    </>
  );
}

function Name({ lines, size, width }: { lines: string[]; size: number; width: number }) {
  return (
    <b style={{ "--size": (size / width).toFixed(4) } as CSSProperties}>
      {lines.map((line, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the lines of one name never reorder
        <span key={i}>{line}</span>
      ))}
    </b>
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
  const left = todayDone
    ? "오늘 일정은 끝났어요"
    : isToday && !plan.allDay
      ? timeLeft(plan, kstMinuteOfDay(now))
      : null;
  return (
    <>
      {/* Only the name is live: the countdown below changes every minute. */}
      <h3 aria-live="polite">{plan.name}</h3>
      <p>
        {planTime(plan)}
        {plan.place && <span>{plan.place}</span>}
      </p>
      {(left || plan.clash) && (
        <p className={styles.left}>
          {left}
          {plan.clash && (
            <span>
              {plan.clash.name} 일정과 {formatSpan(plan.clash.minutes)} 겹쳐요
            </span>
          )}
        </p>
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

function timeLeft(plan: Plan, minute: number): string {
  if (plan.past) return plan.due ? "마감이 지났어요" : "끝났어요";
  if (plan.current && plan.end <= plan.start) return "지금이에요";
  if (plan.current) return `${formatSpan(plan.end - minute)} 남았어요`;
  const left = formatSpan(plan.start - minute);
  return plan.due ? `마감까지 ${left}` : `${left} 뒤에 시작해요`;
}

function WeekArch({ day, dated }: { day: Day; dated: boolean }) {
  const stones = stonesOf(day);
  const layout = layoutOf(stones.length);
  const [x, y] = layout.opening;
  // Six stones or more leave no room for words this small; the colours still tell the day.
  const named = stones.length <= 5;
  return (
    <span className={styles.stage} style={boxStyle(layout)}>
      <span className={styles.arch}>
        {/* biome-ignore lint/performance/noImgElement: a layer of the picture, sized by CSS */}
        <img
          className={styles.shadow}
          src={dayShadow(Math.max(1, stones.length), true)}
          alt=""
          loading="lazy"
        />
        {stones.length === 0 && <Clay count={1} index={0} plain layout={layout} small />}
        {stones.map((stone, i) => (
          <span key={stone.plan?.key ?? REST}>
            <Clay count={stones.length} index={i} stone={stone} layout={layout} small />
            {named && stone.plan && (
              <span
                className={styles.face}
                style={faceStyle(layout, i, stone)}
                data-past={stone.plan.past || undefined}
              >
                <Name
                  {...fitName(
                    stone.plan.name,
                    {
                      width: layout.stones[i].room[0] * WEEK_WIDTH,
                      height: layout.stones[i].room[1] * WEEK_WIDTH * WEEK_ROOM,
                    },
                    { max: 11.5, min: 9.5 },
                  )}
                  width={WEEK_WIDTH}
                />
              </span>
            )}
          </span>
        ))}
        <span
          className={styles.date}
          data-many={stones.length > 6 || undefined}
          style={{ left: percent(x - 0.026), top: percent(y) }}
        >
          {dated ? (
            <>
              {WEEKDAY[day.weekday]}
              <b>{day.day}</b>
            </>
          ) : (
            <b>{WEEKDAY[day.weekday]}</b>
          )}
        </span>
      </span>
    </span>
  );
}

/** One stone's picture. A finished one has no colour, and dark screens need a darker plain clay. */
function Clay({
  count,
  index,
  stone,
  layout,
  plain = !stone || Boolean(stone.plan?.past),
  small = false,
}: {
  count: number;
  index: number;
  stone?: Stone;
  layout: Layout;
  plain?: boolean;
  small?: boolean;
}) {
  const [left, top, width, height] = layout.stones[index].at;
  const style = { left: percent(left), top: percent(top), width: percent(width) };
  const image = (tone: Parameters<typeof dayStone>[2], className?: string) => (
    // biome-ignore lint/performance/noImgElement: a layer of the picture, sized by CSS
    <img
      className={cn(styles.clay, className)}
      src={dayStone(count, index, tone, small)}
      style={{ ...style, aspectRatio: `${width} / ${height}` }}
      alt=""
      loading={small ? "lazy" : undefined}
      draggable={false}
    />
  );
  if (plain)
    return (
      <>
        {image("over", styles.onLight)}
        {image("over-dark", styles.onDark)}
      </>
    );
  return image(stone?.plan ? stone.plan.tone : "rest");
}

function boxStyle({ box }: Layout): CSSProperties {
  return {
    "--left": box[0],
    "--top": box[1],
    "--wide": (box[2] - box[0]).toFixed(4),
    "--high": (box[3] - box[1]).toFixed(4),
  } as CSSProperties;
}

function faceStyle(layout: Layout, index: number, { plan }: Stone): CSSProperties {
  const { face, room } = layout.stones[index];
  return {
    left: percent(face[0]),
    top: percent(face[1]),
    width: percent(room[0]),
    height: percent(room[1]),
    "--ink": plan ? ARCH_INKS[plan.tone] : "#fff",
  } as CSSProperties;
}

/** A tapped stone hops out of the arch, away from the middle, and drops back. */
function hop(stone: HTMLElement | null, x: number) {
  if (!stone || reducedMotion()) return;
  stone.animate(
    [
      { translate: "0 0" },
      {
        translate: `${((x - 0.49) * 26).toFixed(1)}px -13px`,
        offset: 0.4,
        easing: "cubic-bezier(0.4, 0, 0.3, 1)",
      },
      { translate: "0 0" },
    ],
    { duration: 380, easing: "cubic-bezier(0.2, 0.8, 0.3, 1)", composite: "add" },
  );
}
