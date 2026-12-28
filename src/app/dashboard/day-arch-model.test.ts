import { describe, expect, it } from "vitest";
import type { EventView } from "@/lib/data/events";
import {
  buildWeek,
  dayAhead,
  eventOnDay,
  fitName,
  nextPlan,
  planLabel,
  planTime,
  stonesOf,
  weekDateKeys,
  weekRange,
} from "./day-arch-model";

const kst = (date: string, time: string) => new Date(`${date}T${time}:00+09:00`).toISOString();
/** Wednesday, 10:48. */
const NOW = new Date(kst("2026-12-09", "10:48"));

const course = (name: string, schedule: string[], category = "semester") => ({
  id: name,
  name,
  professor: null,
  color: null,
  location: null,
  schedule,
  category,
});

const event = (patch: Partial<EventView>): EventView =>
  ({
    id: patch.title ?? "e",
    kind: "etc",
    title: "모임",
    courseId: null,
    courseName: null,
    courseColor: null,
    color: null,
    location: null,
    allDay: false,
    startsAt: kst("2026-12-09", "15:00"),
    endsAt: null,
    ...patch,
  }) as EventView;

const wednesday = (events: EventView[], courses: ReturnType<typeof course>[] = [], now = NOW) =>
  buildWeek(courses, events, now)[2];

describe("the week of arches", () => {
  it("runs Monday to Sunday, and from Sunday on it is the coming week", () => {
    expect(weekDateKeys(NOW)[0]).toBe("2026-12-07");
    expect(weekDateKeys(NOW)[6]).toBe("2026-12-13");
    const sunday = new Date(kst("2026-12-13", "09:00"));
    expect(weekDateKeys(sunday)[0]).toBe("2026-12-13");
    expect(weekDateKeys(sunday)[6]).toBe("2026-12-19");
    expect(weekRange(NOW)).toEqual({
      fromIso: kst("2026-12-07", "00:00"),
      toIso: kst("2026-12-14", "00:00"),
    });
  });

  it("puts classes and events of a day in one order", () => {
    const day = wednesday(
      [
        event({
          title: "알바",
          startsAt: kst("2026-12-09", "17:00"),
          endsAt: kst("2026-12-09", "21:00"),
        }),
        event({
          kind: "assignment",
          title: "보고서",
          startsAt: kst("2026-12-01", "09:00"),
          endsAt: kst("2026-12-09", "23:59"),
        }),
        event({ title: "학회", allDay: true, startsAt: kst("2026-12-09", "00:00") }),
        event({ kind: "class", title: "자료구조" }),
      ],
      [course("자료구조", ["수 09:00-10:30"]), course("영어 회화", ["수 11:00-12:00"], "personal")],
    );
    expect(day.isToday).toBe(true);
    expect(day.plans.map((p) => p.name)).toEqual(["학회", "자료구조", "알바", "보고서"]);
    expect(day.plans.map((p) => p.past)).toEqual([false, true, false, false]);
    expect(day.plans.map(planTime)).toEqual(["종일", "9:00~10:30", "17:00~21:00", "23:59까지"]);
  });

  it("leaves another term without dates, events or finished classes", () => {
    const week = buildWeek([course("자료구조", ["월 09:00-10:30"])], [event({})], NOW, false);
    expect(week.some((d) => d.isToday)).toBe(false);
    expect(week.flatMap((d) => d.plans).map((p) => [p.name, p.past])).toEqual([
      ["자료구조", false],
    ]);
  });

  it("marks days before today as over, and what is on now", () => {
    const week = buildWeek([course("설계", ["화 10:00-12:00", "수 10:00-12:00"])], [], NOW);
    expect(week[1].plans[0]).toMatchObject({ past: true, current: false });
    expect(week[2].plans[0]).toMatchObject({ past: false, current: true });
    expect(planLabel(week[2].plans[0])).toBe("설계, 10:00부터 12:00까지, 지금 수업");
  });

  it("says which plan another one runs into", () => {
    const day = wednesday(
      [
        event({
          title: "면담",
          startsAt: kst("2026-12-09", "16:30"),
          endsAt: kst("2026-12-09", "17:30"),
        }),
        event({ title: "마감", startsAt: kst("2026-12-09", "16:00") }),
      ],
      [course("캡스톤", ["수 14:00-17:00"])],
    );
    expect(day.plans.map((p) => p.clash)).toEqual([
      { name: "면담", minutes: 30, later: false },
      null,
      { name: "캡스톤", minutes: 30, later: true },
    ]);
  });
});

describe("an event on a day", () => {
  const span = (from: [string, string], to: [string, string], allDay = false) =>
    event({ startsAt: kst(...from), endsAt: kst(...to), allDay });

  it("stands on every day it covers", () => {
    const trip = span(["2026-12-08", "14:00"], ["2026-12-10", "18:00"]);
    expect(eventOnDay(trip, "2026-12-07")).toBeNull();
    expect(eventOnDay(trip, "2026-12-08")).toMatchObject({ start: 840, end: 1440 });
    expect(eventOnDay(trip, "2026-12-09")).toMatchObject({ allDay: true });
    expect(eventOnDay(trip, "2026-12-10")).toMatchObject({ start: 0, end: 1080 });
    expect(eventOnDay(trip, "2026-12-11")).toBeNull();
  });

  it("keeps an all-day event on its last day, as the calendar does", () => {
    const festival = span(["2026-12-08", "00:00"], ["2026-12-10", "00:00"], true);
    expect(eventOnDay(festival, "2026-12-10")).toMatchObject({ allDay: true });
    expect(eventOnDay(festival, "2026-12-11")).toBeNull();
  });

  it("keeps a late night with the evening it began", () => {
    const party = span(["2026-12-08", "22:00"], ["2026-12-09", "02:00"]);
    expect(eventOnDay(party, "2026-12-08")).toMatchObject({ start: 1320, end: 1560 });
    const tuesday = buildWeek([], [party], NOW)[1];
    expect(planTime(tuesday.plans[0])).toBe("22:00~다음 날 2:00");
    expect(
      eventOnDay(span(["2026-12-08", "22:00"], ["2026-12-09", "02:00"]), "2026-12-09"),
    ).toBeNull();
    const untilMidnight = span(["2026-12-08", "20:00"], ["2026-12-09", "00:00"]);
    expect(eventOnDay(untilMidnight, "2026-12-08")).toMatchObject({ start: 1200, end: 1440 });
    expect(eventOnDay(untilMidnight, "2026-12-09")).toBeNull();
  });

  it("shows last night on both days until it is really over", () => {
    const party = span(["2026-12-08", "22:00"], ["2026-12-09", "02:00"]);
    const [, tuesday, today] = buildWeek([], [party], new Date(kst("2026-12-09", "01:00")));
    expect(tuesday.plans[0]).toMatchObject({ current: true, past: false });
    expect(today.plans[0]).toMatchObject({ start: 0, end: 120, current: true, past: false });
    const [, before, after] = buildWeek([], [party], new Date(kst("2026-12-09", "02:00")));
    expect(before.plans[0]).toMatchObject({ current: false, past: true });
    expect(after.plans).toEqual([]);
  });

  it("keeps the focused stone when the day moves on", () => {
    const hours = Array.from({ length: 11 }, (_, i) =>
      event({ id: `h${i}`, startsAt: kst("2026-12-09", `${String(8 + i).padStart(2, "0")}:00`) }),
    );
    const day = wednesday(hours, [], new Date(kst("2026-12-09", "16:30")));
    const keys = (held?: string) => stonesOf(day, held).map((stone) => stone.plan?.key);
    expect(keys()).not.toContain("event-h1");
    expect(keys("event-h1")).toContain("event-h1");
    expect(keys("event-h1")).toHaveLength(8);
    expect(stonesOf(day, "event-h1").at(-1)?.rest).toHaveLength(4);
  });

  it("shows a season only on its first day", () => {
    const vacation = span(["2026-12-09", "00:00"], ["2027-02-28", "23:59"], true);
    expect(eventOnDay(vacation, "2026-12-09")).toMatchObject({ allDay: true });
    expect(eventOnDay(vacation, "2026-12-10")).toBeNull();
  });
});

describe("stones", () => {
  const plans = (count: number) =>
    Array.from({ length: count }, (_, i) =>
      event({
        id: String(i),
        title: `일정 ${i}`,
        startsAt: kst("2026-12-09", `${String(8 + i).padStart(2, "0")}:00`),
        endsAt: kst("2026-12-09", `${String(8 + i).padStart(2, "0")}:50`),
      }),
    );

  it("gives every plan a stone up to eight", () => {
    expect(stonesOf(wednesday([])).length).toBe(0);
    expect(stonesOf(wednesday(plans(8))).every((s) => s.plan)).toBe(true);
  });

  it("gathers the rest in the last stone and loses none", () => {
    const stones = stonesOf(wednesday(plans(11)));
    expect(stones).toHaveLength(8);
    expect(stones[7].rest).toHaveLength(4);
    const all = stones.flatMap((s) => s.rest ?? [s.plan]);
    expect(new Set(all.map((p) => p?.key)).size).toBe(11);
  });

  it("always keeps the next plan in the arch", () => {
    const evening = new Date(kst("2026-12-09", "17:10"));
    const day = wednesday(plans(11), [], evening);
    expect(nextPlan(day)?.name).toBe("일정 9");
    expect(stonesOf(day).some((s) => s.plan?.name === "일정 9")).toBe(true);
  });
});

describe("the next plan", () => {
  it("is the one with a time, not the all-day one", () => {
    const day = wednesday(
      [event({ title: "축제", allDay: true, startsAt: kst("2026-12-09", "00:00") })],
      [course("확률", ["수 13:00-14:30"])],
    );
    expect(nextPlan(day)?.name).toBe("확률");
  });

  it("is the last that ended once a busy day is over, and it is in the arch", () => {
    const events = Array.from({ length: 11 }, (_, i) =>
      event({
        id: String(i),
        title: `일정 ${i}`,
        startsAt: kst("2026-12-09", `${8 + i < 10 ? "0" : ""}${8 + i}:00`),
        endsAt: kst("2026-12-09", `${8 + i < 10 ? "0" : ""}${8 + i}:50`),
      }),
    );
    const day = wednesday(events, [], new Date(kst("2026-12-09", "23:00")));
    expect(nextPlan(day)?.name).toBe("일정 10");
    expect(stonesOf(day).some((s) => s.plan === nextPlan(day))).toBe(true);
  });

  it("gives a plan without an end one hour", () => {
    const meeting = event({ startsAt: kst("2026-12-09", "10:00") });
    expect(wednesday([meeting]).plans[0]).toMatchObject({ past: false, current: true });
    const later = new Date(kst("2026-12-09", "11:00"));
    expect(wednesday([meeting], [], later).plans[0]).toMatchObject({ past: true, current: false });
  });
});

describe("a name on a stone", () => {
  const face = { width: 80, height: 70 };
  const size = { max: 20, min: 12.5 };

  it("is as large as it fits, with whole words", () => {
    expect(fitName("자료구조", face, size)).toEqual({
      size: 20,
      lines: ["자료구조"],
      whole: true,
    });
    expect(fitName("확률과 통계", face, size).lines).toEqual(["확률과", "통계"]);
  });

  it("shrinks before it cuts a word", () => {
    const fit = fitName("인터랙티브 디자인", face, size);
    expect(fit.lines).toEqual(["인터랙티브", "디자인"]);
    expect(fit.size).toBeLessThan(20);
  });

  it("cuts a word it has to cut into even parts", () => {
    expect(fitName("데이터베이스", { width: 40, height: 30 }, { max: 11, min: 9.5 }).lines).toEqual(
      ["데이터", "베이스"],
    );
  });

  it("drops whole words, never part of one", () => {
    const fit = fitName("객체지향 프로그래밍 및 실습", { width: 60, height: 30 }, size);
    expect(fit).toMatchObject({ lines: ["객체지향", "프로그래밍"], whole: false });
  });

  it("never overflows, however long the name", () => {
    for (const name of [
      "미디어커뮤니케이션의이해와실제",
      "데이터베이스 설계 보고서와 발표 자료 올리기 마지막 날",
    ]) {
      const { size: px, lines } = fitName(name, face, size);
      expect(lines.length * px * 1.16).toBeLessThanOrEqual(face.height);
      for (const line of lines) expect([...line].length * px * 0.7).toBeLessThanOrEqual(face.width);
    }
  });
});

describe("the day after a finished one", () => {
  const at = (time: string) => new Date(kst("2026-12-09", time));
  const ahead = (events: EventView[], time: string) =>
    dayAhead(buildWeek([], events, at(time)), at(time))?.key;
  const today = event({ title: "수업", endsAt: kst("2026-12-09", "16:00") });
  const friday = event({ title: "시험", kind: "exam", startsAt: kst("2026-12-11", "10:00") });

  it("opens the next day with plans an hour after the last one", () => {
    expect(ahead([today, friday], "16:30")).toBeUndefined();
    expect(ahead([today, friday], "17:00")).toBe("2026-12-11");
  });

  it("stays on today while something is left, or when nothing follows", () => {
    const due = event({ title: "과제", kind: "assignment", startsAt: kst("2026-12-09", "23:59") });
    expect(ahead([today, due, friday], "18:00")).toBeUndefined();
    expect(ahead([today], "18:00")).toBeUndefined();
    expect(ahead([friday], "18:00")).toBeUndefined();
  });
});
