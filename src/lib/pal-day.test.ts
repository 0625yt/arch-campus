import { describe, expect, it } from "vitest";
import { classesOn, type PalDayInput, readPalDay, reviewStreak } from "./pal-day";

const kst = (day: number, time: string) => new Date(`2026-10-${day}T${time}:00+09:00`);
const slot = (courseName: string, from: number, to: number) => ({
  courseName,
  startMinute: from * 60,
  endMinute: to * 60,
});
const event = (
  kind: PalDayInput["events"][number]["kind"],
  title: string,
  starts: Date,
  more: { ends?: Date; allDay?: boolean } = {},
) => ({
  kind,
  title,
  startsAt: starts.toISOString(),
  endsAt: more.ends?.toISOString() ?? null,
  allDay: more.allDay ?? false,
});
const read = (time: string, more: Partial<PalDayInput> = {}) =>
  readPalDay({
    now: kst(14, time),
    slots: [],
    events: [],
    reviewedToday: false,
    dueNow: 0,
    streak: 0,
    ...more,
  });
const classes = [slot("건축사", 9, 11), slot("구조역학", 14, 16)];

describe("readPalDay", () => {
  it("wears headphones during a class, before anything else", () => {
    const events = [event("assignment", "과제", kst(14, "12:00"))];
    expect(read("10:59", { slots: classes, events })).toEqual({
      form: "phones",
      line: "지금은 건축사 수업 시간이에요.",
    });
    expect(read("11:00", { slots: classes })?.form).toBe("toast");
  });

  it("rests between classes but not before the first or in a short break", () => {
    expect(read("12:30", { slots: classes })?.line).toBe("다음 수업까지 1시간 30분 비어 있어요.");
    expect(read("08:00", { slots: classes })).toBeNull();
    expect(read("13:45", { slots: classes })).toBeNull();
  });

  it("rings when something is due within a day", () => {
    const at = (when: Date) => read("13:00", { events: [event("assignment", "과제", when)] });
    expect(at(kst(14, "18:30"))?.line).toBe("과제, 5시간 남았어요.");
    expect(at(kst(14, "13:20"))?.line).toBe("과제, 20분 남았어요.");
    expect(at(kst(15, "13:00"))?.form).toBe("clock");
    expect(at(kst(15, "13:01"))).not.toMatchObject({ form: "clock" });
    expect(at(kst(14, "12:59"))).not.toMatchObject({ form: "clock" });
  });

  it("counts an assignment by its end and an all-day one by its day", () => {
    const long = event("assignment", "보고서", kst(10, "00:00"), {
      ends: kst(15, "23:59"),
      allDay: true,
    });
    expect(read("13:00", { events: [long] })?.line).toBe("보고서, 내일까지예요.");
    const today = event("presentation", "발표", kst(14, "00:00"), { allDay: true });
    expect(read("23:30", { events: [today] })?.line).toBe("발표, 오늘이에요.");
  });

  it("does not let an all-day item today hide what is due in minutes", () => {
    const talk = event("presentation", "발표", kst(14, "00:00"), { allDay: true });
    const due = event("assignment", "과제", kst(14, "10:20"));
    expect(read("10:00", { events: [talk, due] })?.line).toBe("과제, 20분 남았어요.");
  });

  it("keeps drinking coffee through an exam period, and never calls it a finished day", () => {
    const period = event("exam", "기말고사 기간", kst(12, "00:00"), {
      ends: kst(16, "23:59"),
      allDay: true,
    });
    expect(read("22:00", { events: [period], reviewedToday: true })?.form).toBe("coffee");
    const due = event("assignment", "과제", kst(14, "22:20"));
    expect(read("22:00", { events: [period, due] })?.line).toBe("과제, 20분 남았어요.");
    expect(read("22:00", { events: [period] })?.line).toBe("기말고사 기간, 이어지는 중이에요.");
    const sitting = event("exam", "중간고사", kst(14, "14:00"));
    expect(read("14:01", { events: [sitting], reviewedToday: true })).toBeNull();
    expect(read("17:00", { events: [sitting], reviewedToday: true })?.form).toBe("star");
    const festival = event("etc", "축제", kst(14, "00:00"), { allDay: true });
    expect(read("22:00", { events: [festival], reviewedToday: true })).toBeNull();
  });

  it("needs coffee up to three days before an exam", () => {
    const exam = (day: number) => [event("exam", "중간고사", kst(day, "10:00"))];
    expect(read("13:00", { events: exam(17) })?.line).toBe("중간고사, 3일 남았어요.");
    expect(read("08:00", { events: exam(14) })?.line).toBe("중간고사, 오늘이에요.");
    expect(read("13:00", { events: exam(18) })?.form).not.toBe("coffee");
  });

  it("puts a deadline before tomorrow's exam, and today's exam before a deadline", () => {
    const due = event("assignment", "과제", kst(14, "23:00"));
    const exam = (day: number) => event("exam", "시험", kst(day, "20:00"));
    expect(read("13:00", { events: [exam(15), due] })?.form).toBe("clock");
    expect(read("13:00", { events: [exam(14), due] })?.form).toBe("coffee");
  });

  it("is a star only when the day and its reviews are over", () => {
    const work = event("etc", "알바", kst(14, "18:00"), { ends: kst(14, "21:00") });
    const day = { slots: classes, events: [work], reviewedToday: true };
    expect(read("21:00", day)?.form).toBe("star");
    expect(read("20:00", day)).toBeNull();
    expect(read("21:00", { ...day, dueNow: 2 })).toBeNull();
    expect(read("21:00", { ...day, reviewedToday: false })).toBeNull();
  });

  it("burns from the third day of reviews in a row", () => {
    const day = { slots: classes, reviewedToday: true, dueNow: 4 };
    expect(read("08:00", { ...day, streak: 3 })?.line).toBe("3일째 이어서 복습하고 있어요.");
    expect(read("08:00", { ...day, streak: 15 })?.line).toBe("2주 넘게 이어서 복습하고 있어요.");
    expect(read("08:00", { ...day, streak: 2 })).toBeNull();
    expect(read("08:00", { ...day, reviewedToday: false, streak: 5 })).toBeNull();
  });

  it("floats on an empty day, but not on one with a plan that started earlier", () => {
    expect(read("13:00")?.form).toBe("cloud");
    const trip = event("etc", "엠티", kst(13, "00:00"), { ends: kst(14, "23:59"), allDay: true });
    expect(read("13:00", { events: [trip] })).toBeNull();
    const over = event("etc", "어제", kst(13, "10:00"), { ends: kst(14, "00:00") });
    expect(read("13:00", { events: [over] })?.form).toBe("cloud");
  });
});

describe("classesOn", () => {
  const weekly = [
    { courseId: "a", ...slot("건축사", 9, 11) },
    { courseId: "b", ...slot("구조역학", 14, 16) },
  ];
  const meeting = (courseId: string | null, starts: Date, ends: Date) => ({
    ...event("class", "보강", starts, { ends }),
    courseId,
    courseName: courseId && "건축사",
  });
  it("follows the calendar for a course that has classes there, the timetable for others", () => {
    const moved = [
      meeting("a", kst(13, "09:00"), kst(13, "11:00")),
      meeting("a", kst(14, "17:00"), kst(14, "19:00")),
    ];
    expect(classesOn("2026-10-14", weekly, moved)).toMatchObject([
      { courseName: "구조역학", startMinute: 14 * 60 },
      { courseName: "건축사", startMinute: 17 * 60, endMinute: 19 * 60 },
    ]);
    expect(classesOn("2026-10-14", weekly, moved.slice(0, 1))).toHaveLength(1);
    expect(classesOn("2026-10-14", weekly, [])).toHaveLength(2);
  });
});

describe("reviewStreak", () => {
  it("counts back from today, or from yesterday before today's review", () => {
    const days = new Set(["2026-10-01", "2026-09-30", "2026-09-29", "2026-09-27"]);
    expect(reviewStreak(days, "2026-10-01")).toBe(3);
    expect(reviewStreak(days, "2026-10-02")).toBe(3);
    expect(reviewStreak(days, "2026-10-03")).toBe(0);
  });
});
