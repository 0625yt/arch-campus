import { describe, expect, it } from "vitest";
import {
  htmlToText,
  isSchoolUrl,
  robotsAllows,
  schoolDomain,
  submissionAcademicYear,
  validateCalendarAnswer,
} from "./academic-calendar-submission";

const answer = (events: object[], stated = 2027) => JSON.stringify({ stated_year: stated, events });
const event = (start: string, end: string, title: string) => ({ start, end, title });

describe("validateCalendarAnswer", () => {
  const page = "2027학년도 학사일정\n3.2(화) 개강\n3.8 ~ 12 수강정정\n5월 5일 어린이날";

  it("keeps events written on the page, including a day-only range end", () => {
    const events = [
      event("2027-03-08", "2027-03-12", "수강정정"),
      event("2027-03-02", "2027-03-02", "개강"),
      event("2027-05-05", "2027-05-05", "어린이날"),
    ];
    expect(validateCalendarAnswer(answer(events), 2027, page).map((e) => e.title)).toEqual([
      "개강",
      "수강정정",
      "어린이날",
    ]);
  });

  it("drops invented titles and dates borrowed from nowhere", () => {
    const events = [
      event("2027-03-02", "2027-03-02", "종강"),
      event("2027-04-20", "2027-04-20", "개강"),
    ];
    expect(validateCalendarAnswer(answer(events), 2027, page)).toEqual([]);
  });

  it("requires the page and the model to state the year", () => {
    const events = [event("2027-03-02", "2027-03-02", "개강")];
    expect(validateCalendarAnswer(answer(events, 2026), 2027, page)).toEqual([]);
    expect(validateCalendarAnswer(answer(events), 2027, "3.2 개강")).toEqual([]);
    expect(validateCalendarAnswer(answer(events, 2026), 2027, null)).toEqual([]);
  });

  it("limits image answers to the school year, ordered ranges and short titles", () => {
    const events = [
      event("2027-02-28", "2027-02-28", "이전 학년도"),
      event("2028-02-29", "2028-02-29", "학년말"),
      event("2028-03-01", "2028-03-01", "다음 학년도"),
      event("2028-02-28", "2028-04-01", "학년도를 넘는 기간"),
      event("2027-03-05", "2027-03-04", "거꾸로"),
      event("2027-03-01", "2027-12-01", "너무 긴 기간"),
      event("2027-02-30", "2027-03-01", "없는 날짜"),
      event("2027-04-01", "2027-04-01", "x".repeat(181)),
    ];
    expect(validateCalendarAnswer(answer(events, 0), 2027, null).map((e) => e.title)).toEqual([
      "학년말",
    ]);
  });

  it("returns nothing for an unreadable answer", () => {
    expect(validateCalendarAnswer("죄송해요", 2027, null)).toEqual([]);
  });
});

describe("school addresses", () => {
  it("reduces a homepage to the school's domain", () => {
    expect(schoolDomain("http://www.hansung.ac.kr/x")).toBe("hansung.ac.kr");
    expect(schoolDomain("www.korea.edu")).toBe("korea.edu");
    expect(schoolDomain("ac.kr")).toBeNull();
    expect(schoolDomain("http://10.0.0.1")).toBeNull();
    expect(schoolDomain(null)).toBeNull();
  });

  it("accepts only https on that domain", () => {
    const ok = (url: string) => isSchoolUrl(new URL(url), "hansung.ac.kr");
    expect(ok("https://hansung.ac.kr/a")).toBe(true);
    expect(ok("https://cms.hansung.ac.kr/a")).toBe(true);
    expect(ok("http://hansung.ac.kr/a")).toBe(false);
    expect(ok("https://evilhansung.ac.kr/a")).toBe(false);
    expect(ok("https://hansung.ac.kr.evil.com/a")).toBe(false);
    expect(ok("https://hansung.ac.kr:8443/a")).toBe(false);
    expect(ok("https://user@hansung.ac.kr/a")).toBe(false);
  });
});

describe("robotsAllows", () => {
  const robots = "User-agent: *\nDisallow: /private\nAllow: /private/calendar\nDisallow: /*.do$";

  it("applies the longest rule with wildcards and anchors", () => {
    expect(robotsAllows(robots, "/private/a", "ArchCampusCalendarBot")).toBe(false);
    expect(robotsAllows(robots, "/private/calendar", "ArchCampusCalendarBot")).toBe(true);
    expect(robotsAllows(robots, "/kr/list.do", "ArchCampusCalendarBot")).toBe(false);
    expect(robotsAllows(robots, "/kr/list.do?y=2027", "ArchCampusCalendarBot")).toBe(true);
  });

  it("prefers the group that names this bot", () => {
    const named = "User-agent: ArchCampusCalendarBot\nDisallow: /\n\nUser-agent: *\nDisallow:";
    expect(robotsAllows(named, "/a", "ArchCampusCalendarBot")).toBe(false);
    expect(robotsAllows(named, "/a", "OtherBot")).toBe(true);
  });
});

it("asks about the KST calendar year", () => {
  expect(submissionAcademicYear(new Date("2026-12-31T15:00:00Z"))).toBe(2027);
});

it("turns a calendar table into lines", () => {
  expect(
    htmlToText("<script>x()</script><table><tr><td>3.2</td><td>개강&amp;수업</td></tr></table>"),
  ).toBe("3.2 개강&수업");
});
