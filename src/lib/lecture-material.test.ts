import { expect, it } from "vitest";
import {
  isLectureText,
  lectureMaterialText,
  lecturePageStart,
  quoteTime,
} from "./lecture-material";
import { announcementEventIds, lectureNotesText } from "./lecture-notes-text";
import { joinNotices, type LectureNotes } from "./lecture-recording";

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
  expect(fullText).toContain("=== Page 1 ===\n[수업 00:00~02:00]\n오늘은");
  expect(fullText).toContain("[수업 06:00~06:40]");
  expect(pageCount).toBe(4);
  expect(isLectureText(fullText)).toBe(true);
  expect(isLectureText("=== Page 1 ===\n강의 자료")).toBe(false);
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
  const quiz = { kind: "etc" as const, date: "", quote: "다음 주 월요일에 퀴즈를 볼게요." };
  const exam = { kind: "exam" as const, date: "2026-04-20", quote: "중간고사는 4월 20일이에요." };
  const [id] = announcementEventIds(lecture, [quiz]);
  expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  // Organizing again may find another notice first; the known one keeps its id.
  expect(announcementEventIds(lecture, [exam, quiz])[1]).toBe(id);
  expect(announcementEventIds(lecture, [{ ...exam, quote: "범위는 4장까지예요." }])).toEqual(
    announcementEventIds(lecture, [exam]),
  );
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

it("keeps one notice for one exam or assignment", () => {
  const notice = (over: object) => ({
    at: 0,
    quote: "",
    kind: "assignment" as const,
    title: "과제 2",
    date: "",
    time: "",
    detail: "",
    ...over,
  });
  const dated = notice({ at: 330, date: "2025-11-21", time: "23:59" });
  const remark = notice({ at: 320, title: "과제 2 원형 큐 구현", detail: "C 언어" });
  expect(joinNotices([remark, dated])).toEqual([{ ...dated, detail: "C 언어" }]);
  // Two exam remarks on one day are one exam, however far apart they were said.
  const exam = { kind: "exam" as const, date: "2025-10-24" };
  expect(
    joinNotices([
      notice({ ...exam, title: "중간고사", at: 10 }),
      notice({ ...exam, title: "시험 범위", at: 3000 }),
    ]),
  ).toHaveLength(1);
  // Different work stays apart, even when it was announced together or is due together.
  expect(joinNotices([dated, notice({ at: 340, title: "과제 3" })])).toHaveLength(2);
  expect(joinNotices([dated, notice({ title: "독후감", date: dated.date })])).toHaveLength(2);
  const cancelled = notice({ kind: "etc", title: "휴강", date: "2025-11-03" });
  expect(joinNotices([cancelled, notice({ kind: "etc", title: "보강", at: 30 })])).toHaveLength(2);
  expect(joinNotices([dated, notice({ title: "팀 보고서", at: 400 })])).toHaveLength(2);
  // A range in the title is not a second exam.
  expect(
    joinNotices([
      notice({ ...exam, title: "중간고사" }),
      notice({ ...exam, title: "중간고사 1~5장", at: 900 }),
    ]),
  ).toHaveLength(1);
  expect(
    joinNotices([
      notice({ ...exam, title: "중간고사" }),
      notice({ kind: "exam", title: "기말고사", at: 20 }),
    ]),
  ).toHaveLength(2);
  // Two exams on one day both stay: their names or their times tell them apart.
  expect(
    joinNotices([
      notice({ ...exam, title: "이론 시험" }),
      notice({ ...exam, title: "실습 시험", at: 5 }),
    ]),
  ).toHaveLength(2);
  expect(
    joinNotices([
      notice({ ...exam, title: "중간고사", time: "09:00" }),
      notice({ ...exam, title: "중간고사", time: "14:00", at: 5 }),
    ]),
  ).toHaveLength(2);
  expect(
    joinNotices([
      notice({ ...exam, title: "자료구조 중간고사", time: "09:00" }),
      notice({ ...exam, title: "금요일 시험 3장까지", at: 5 }),
    ]),
  ).toHaveLength(1);
});
