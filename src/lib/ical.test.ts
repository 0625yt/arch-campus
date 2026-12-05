import { describe, expect, it } from "vitest";
import { createIcalendar, escapeIcalText } from "./ical";

describe("iCalendar export", () => {
  it("escapes user text and emits UTC timed events", () => {
    const text = createIcalendar(
      [
        {
          id: "event-1",
          title: "시험, 1차",
          notes: "1장; 복습\n계산기",
          startsAt: "2026-09-29T01:00:00.000Z",
          endsAt: "2026-09-29T02:30:00.000Z",
          allDay: false,
          location: "공학관 101",
          recurrenceRule: null,
          reminderMinutes: 10,
        },
      ],
      new Date("2026-09-28T00:00:00.000Z"),
    );
    expect(text).toContain("DTSTART:20260929T010000Z");
    expect(text).toContain("SUMMARY:시험\\, 1차");
    expect(text).toContain("DESCRIPTION:1장\\; 복습\\n계산기");
    expect(text).toContain("TRIGGER:-PT10M");
    expect(text.endsWith("\r\n")).toBe(true);
  });

  it("uses KST calendar dates for all-day events", () => {
    const text = createIcalendar([
      {
        id: "event-2",
        title: "과제 마감",
        notes: null,
        startsAt: "2026-09-29T15:00:00.000Z",
        endsAt: null,
        allDay: true,
        location: null,
        recurrenceRule: null,
        reminderMinutes: null,
      },
    ]);
    expect(text).toContain("DTSTART;VALUE=DATE:20260930");
    expect(text).toContain("DTEND;VALUE=DATE:20261001");
  });

  it("escapes backslashes", () => {
    expect(escapeIcalText("A\\B")).toBe("A\\\\B");
    expect(escapeIcalText("A\rB")).toBe("A\\nB");
  });

  it("folds Korean titles by byte and preserves an inclusive all-day span", () => {
    const title = "건축설계 최종 발표 🏛️ ".repeat(8);
    const text = createIcalendar([
      {
        id: "event-3",
        title,
        notes: null,
        startsAt: "2026-09-29T15:00:00Z",
        endsAt: "2026-10-01T14:59:00Z",
        allDay: true,
        location: null,
        recurrenceRule: null,
        reminderMinutes: null,
        updatedAt: "2026-09-30T05:00:00Z",
      },
    ]);
    expect(text).toContain("DTEND;VALUE=DATE:20261002");
    expect(text).toContain("LAST-MODIFIED:20260930T050000Z");
    expect(text.replace(/\r\n /g, "")).toContain(`SUMMARY:${title}\r\n`);
    expect(text.split("\r\n").every((line) => Buffer.byteLength(line) <= 75)).toBe(true);
  });
});
