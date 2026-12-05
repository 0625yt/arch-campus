import { describe, expect, it } from "vitest";
import { findAssignmentDeadline } from "@/lib/assignment-deadline";

describe("assignment deadline suggestions", () => {
  const mondayEvening = new Date("2026-11-23T14:50:00Z");
  it("reads Korean weekdays and times in Seoul", () => {
    const line = "과제 마감 금요일 오후 6시 30분까지";
    expect(findAssignmentDeadline([line], line, mondayEvening)).toEqual({
      date: "2026-11-27",
      time: "18:30",
      source: line,
    });
  });
  it("leaves the date open if two deadlines appear", () => {
    expect(
      findAssignmentDeadline([], "초안 마감 11월 26일\n최종 마감 11월 27일", mondayEvening),
    ).toMatchObject({ date: "", time: "" });
  });
  it("does not normalize an impossible date into a different day", () => {
    expect(findAssignmentDeadline([], "마감 2027년 2월 30일", mondayEvening)).toMatchObject({
      date: "",
    });
  });
});
