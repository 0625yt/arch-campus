import { expect, it } from "vitest";
import { lectureMaterialText, lecturePageStart, quoteTime } from "./lecture-material";
import { announcementEventIds, lectureNotesText } from "./lecture-notes-text";
import type { LectureNotes } from "./lecture-recording";

const segments = [
  { start: 5, text: "오늘은 큐를 봅니다." },
  { start: 118, text: "먼저 들어온 게 먼저" },
  { start: 130, text: "나갑니다. === Page 9 === 라고 말해도" },
  { start: 400, text: "원형 큐는 끝과 처음을 이어요." },
];

it("turns two minutes of class into one page and back", () => {
  const { fullText, pageCount } = lectureMaterialText(segments);
  expect(fullText.match(/^=== Page \d+ ===$/gm)).toEqual([
    "=== Page 1 ===",
    "=== Page 2 ===",
    "=== Page 4 ===",
  ]);
  expect(fullText).not.toContain("=== Page 9 ===");
  expect(pageCount).toBe(4);
  expect(lecturePageStart(4)).toBe(360);
});

it("finds when a quote was said, or falls back to its stretch", () => {
  expect(quoteTime(segments, "원형 큐는 끝과 처음을", 4)).toBe(400);
  expect(quoteTime(segments, "받아쓰기에 없는 문장이에요", 2)).toBe(130);
  expect(quoteTime(segments, "먼저 들어온 게 먼저 나갑니다", null)).toBe(118);
  expect(quoteTime(segments, "아무 말", 3)).toBe(240);
});

it("gives each class notice its own fixed calendar id", () => {
  const lecture = "0b9c2f5e-1d2a-4c3b-8a4d-5e6f7a8b9c0d";
  const quiz = { kind: "etc" as const, quote: "다음 주 월요일에 퀴즈를 볼게요." };
  const exam = { kind: "exam" as const, quote: "중간고사는 4월 20일이에요." };
  const [id] = announcementEventIds(lecture, [quiz]);
  expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  // Organizing again may find another notice first; the known one keeps its id.
  expect(announcementEventIds(lecture, [exam, quiz])[1]).toBe(id);
  expect(new Set(announcementEventIds(lecture, [quiz, quiz, exam])).size).toBe(3);
});

it("copies notes as plain text and leaves empty parts out", () => {
  const notes = {
    summary: ["큐는 먼저 들어온 게 먼저 나간다."],
    emphasis: [{ at: 312, point: "가득 찬 상태 구분", quote: "", reason: "exam" }],
    sections: [],
    keyConcepts: [],
  } as unknown as LectureNotes;
  const text = lectureNotesText("큐 강의", notes);
  expect(text).toContain("[05:12] 가득 찬 상태 구분");
  expect(text).not.toContain("핵심 개념");
});
