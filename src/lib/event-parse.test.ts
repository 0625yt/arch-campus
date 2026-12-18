import { describe, expect, it } from "vitest";
import {
  buildEventParseContext,
  draftStartsAtForSave,
  inferEventKind,
  mondayOfDateKey,
  normalizeReminder,
  normalizeRepeat,
  passedRepeatShiftDays,
  repeatSummary,
  tidyEventTitle,
  weekDayPick,
} from "./event-parse";

describe("tidyEventTitle", () => {
  it("drops stray jamo left by a phone keyboard slip", () => {
    expect(tidyEventTitle("컴공ㅇ 술약속")).toBe("컴공 술약속");
    expect(tidyEventTitle("운영체제 중간고사 ㅠㅠ")).toBe("운영체제 중간고사");
    expect(tidyEventTitle("ㅋㅋ 동아리 회식!!")).toBe("동아리 회식");
  });

  it("removes kind tags the UI adds by itself", () => {
    expect(tidyEventTitle("[과제] 영어 에세이")).toBe("영어 에세이");
    expect(tidyEventTitle("시험: 자료구조 중간")).toBe("자료구조 중간");
  });

  it("keeps a title that is only noise rather than emptying it", () => {
    expect(tidyEventTitle("ㅋㅋㅋ")).toBe("ㅋㅋㅋ");
  });

  it("keeps proper nouns and inner punctuation", () => {
    expect(tidyEventTitle("자료구조 · 스택 실습")).toBe("자료구조 · 스택 실습");
    expect(tidyEventTitle("C++ 과제")).toBe("C++ 과제");
  });
});

describe("mondayOfDateKey", () => {
  it("counts weeks from Monday", () => {
    expect(mondayOfDateKey("2026-12-18")).toBe("2026-12-14"); // Friday
    expect(mondayOfDateKey("2026-12-20")).toBe("2026-12-14"); // Sunday
    expect(mondayOfDateKey("2026-12-21")).toBe("2026-12-21"); // Monday
  });
});

describe("buildEventParseContext", () => {
  it("spells out this week and next week so the model does not do date math", () => {
    const context = buildEventParseContext(new Date("2026-12-18T03:00:00Z"));
    expect(context).toContain("오늘은 2026-12-18(금)");
    expect(context).toContain("지금은 12:00");
    expect(context).toContain("내일 2026-12-19");
    expect(context).toMatch(/- 이번 주: 2026-12-14\(월\) .* 2026-12-20\(일\)/);
    expect(context).toMatch(/- 다음 주: 2026-12-21\(월\) .* 2026-12-27\(일\)/);
  });

  it("uses the KST date near midnight", () => {
    // 2026-12-20 23:30 KST is still Sunday in Korea.
    const context = buildEventParseContext(new Date("2026-12-20T14:30:00Z"));
    expect(context).toContain("오늘은 2026-12-20(일)");
    expect(context).toMatch(/- 다음 주: 2026-12-21\(월\)/);
  });
});

describe("normalizeRepeat", () => {
  it("fills a missing end date with the suggested one", () => {
    expect(normalizeRepeat({ frequency: "weekly", until: null }, "2026-12-23")).toEqual({
      frequency: "weekly",
      until: "2027-02-17",
    });
  });

  it("keeps a valid end date and pulls a too-late one back to the limit", () => {
    expect(normalizeRepeat({ frequency: "weekly", until: "2027-01-20" }, "2026-12-23")?.until).toBe(
      "2027-01-20",
    );
    expect(normalizeRepeat({ frequency: "weekly", until: "2028-06-01" }, "2026-12-23")?.until).toBe(
      "2027-12-23",
    );
  });

  it("treats an end before the second occurrence as a single event", () => {
    expect(normalizeRepeat({ frequency: "weekly", until: "2026-12-24" }, "2026-12-23")).toBeNull();
    expect(normalizeRepeat({ frequency: "weekly", until: "2026-12-23" }, "2026-12-23")).toBeNull();
  });

  it("replaces an impossible end date with the suggested one", () => {
    expect(normalizeRepeat({ frequency: "weekly", until: "2027-02-30" }, "2026-12-23")?.until).toBe(
      "2027-02-17",
    );
  });

  it("drops unknown frequencies", () => {
    expect(normalizeRepeat({ frequency: "hourly", until: null }, "2026-12-23")).toBeNull();
    expect(normalizeRepeat(null, "2026-12-23")).toBeNull();
  });
});

describe("normalizeReminder", () => {
  it("keeps only reminders the form can show", () => {
    expect(normalizeReminder(30)).toBe(30);
    expect(normalizeReminder(1440)).toBe(1440);
    expect(normalizeReminder(45)).toBeNull();
    expect(normalizeReminder(null)).toBeNull();
  });
});

describe("inferEventKind", () => {
  it("reads the kind from common title words", () => {
    expect(inferEventKind("운영체제 중간고사")).toBe("exam");
    expect(inferEventKind("영어 퀴즈")).toBe("exam");
    expect(inferEventKind("DB 설계 발표")).toBe("presentation");
    expect(inferEventKind("스택 실습 보고서 제출")).toBe("assignment");
    expect(inferEventKind("컴공 술약속")).toBe("etc");
  });
});

describe("review fixes", () => {
  it("keeps jamo words and dashes that are part of the title", () => {
    expect(tidyEventTitle("ㅇㅇ 동아리 모임")).toBe("ㅇㅇ 동아리 모임");
    expect(tidyEventTitle("발표-리허설")).toBe("발표-리허설");
  });

  it("does not turn study sessions or loose words into exams", () => {
    expect(inferEventKind("시험 공부")).toBe("etc");
    expect(inferEventKind("final project 회의")).toBe("etc");
    expect(inferEventKind("성능 테스트 스터디")).toBe("etc");
  });
});

describe("draftStartsAtForSave", () => {
  it("saves an all-day draft at 00:00 KST so reminders count from midnight", () => {
    expect(draftStartsAtForSave("2026-12-19T09:00:00+09:00", true)).toBe(
      "2026-12-18T15:00:00.000Z",
    );
  });

  it("keeps a timed draft's instant", () => {
    expect(draftStartsAtForSave("2026-12-19T19:00:00+09:00", false)).toBe(
      "2026-12-19T10:00:00.000Z",
    );
  });
});

describe("repeatSummary", () => {
  it("shows the end date next to the frequency", () => {
    expect(repeatSummary({ frequency: "weekly", until: "2027-02-17" })).toBe(
      "매주 반복 · 2월 17일까지",
    );
  });
});

describe("passedRepeatShiftDays", () => {
  const now = new Date("2026-12-18T09:15:00Z"); // Fri 18:15 KST
  it("moves a weekly slot that already passed today to next week", () => {
    expect(passedRepeatShiftDays("2026-12-18T17:00:00+09:00", false, "weekly", now)).toBe(7);
    expect(passedRepeatShiftDays("2026-12-18T17:00:00+09:00", false, "daily", now)).toBe(1);
  });
  it("keeps a later slot today, all-day events, other days and monthly repeats", () => {
    expect(passedRepeatShiftDays("2026-12-18T21:00:00+09:00", false, "weekly", now)).toBe(0);
    expect(passedRepeatShiftDays("2026-12-18T09:00:00+09:00", true, "weekly", now)).toBe(0);
    expect(passedRepeatShiftDays("2026-12-17T17:00:00+09:00", false, "weekly", now)).toBe(0);
    expect(passedRepeatShiftDays("2026-12-18T17:00:00+09:00", false, "monthly", now)).toBe(0);
    expect(passedRepeatShiftDays("2026-12-18T17:00:00+09:00", false, undefined, now)).toBe(0);
  });
});

describe("weekDayPick", () => {
  it("applies the named time range to the picked day", () => {
    expect(weekDayPick("2026-12-23", "19:00", "21:00")).toEqual({
      starts_at: "2026-12-23T10:00:00.000Z",
      ends_at: "2026-12-23T12:00:00.000Z",
      all_day: false,
      week_only: false,
    });
  });
  it("makes the day all-day when no time was named", () => {
    expect(weekDayPick("2026-12-23", null, null)).toMatchObject({ all_day: true, ends_at: null });
  });
});
