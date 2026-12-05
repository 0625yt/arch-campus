import { expect, it } from "vitest";
import type { TimetableCourseT } from "@/lib/schemas";
import { applyMeetingCheck, hasSameDayRoomAmbiguity, MeetingCheck } from "./timetable-image-check";

it("corrects a misplaced weekday without accepting a different course's room", () => {
  const course: TimetableCourseT = {
    name: "자료구조",
    confidence: 0.59,
    slots: [
      { weekday: "THU", startTime: "14:00", endTime: "14:50", location: "공학관 403호" },
      { weekday: "THU", startTime: "16:00", endTime: "17:50", location: "공학관 410호" },
    ],
  };
  const audit = MeetingCheck.parse({
    slots: [
      { weekday: "THU", startPeriod: 6, endPeriod: 6, location: "공학관403호" },
      { weekday: "FRI", startPeriod: 8, endPeriod: 9, location: "공학관410호" },
    ],
  });
  expect(
    applyMeetingCheck(course, {
      slots: [audit.slots[0], { ...audit.slots[1], location: "다른 강의실" }],
    }),
  ).toBe(false);
  expect(course.slots[1].weekday).toBe("THU");
  expect(hasSameDayRoomAmbiguity(course)).toBe(true);
  expect(applyMeetingCheck(course, audit)).toBe(true);
  expect(hasSameDayRoomAmbiguity(course)).toBe(false);
  expect(course.slots[1]).toMatchObject({
    weekday: "FRI",
    startPeriod: 8,
    endPeriod: 9,
    startTime: "",
    location: "공학관410호",
  });
});
