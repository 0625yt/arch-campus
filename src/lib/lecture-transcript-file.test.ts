import { describe, expect, it } from "vitest";
import { isTranscriptFile, parseTranscriptFile } from "./lecture-recording";

describe("parseTranscriptFile", () => {
  it("keeps ClovaNote speaker headers as timestamps", () => {
    const raw =
      "참석자 1 00:03\n오늘은 자료구조를 해요.\n\n참석자 1 01:10\n스택은 시험에 나와요.\n";
    const out = parseTranscriptFile(raw);
    expect(out.timed).toBe(true);
    expect(out.segments).toEqual([
      { start: 3, text: "오늘은 자료구조를 해요." },
      { start: 70, text: "스택은 시험에 나와요." },
    ]);
    expect(out.durationSeconds).toBeGreaterThanOrEqual(70);
  });

  it("reads inline [MM:SS] lines", () => {
    const out = parseTranscriptFile("[00:00] 시작\n[00:30] 큐 설명\n[1:00:05] 마무리");
    expect(out.segments.map((s) => s.start)).toEqual([0, 30, 3605]);
  });

  it("reads SRT cues", () => {
    const raw =
      "1\n00:00:01,000 --> 00:00:04,000\n안녕하세요\n\n2\n00:00:05,500 --> 00:00:08,000\n힙 정렬\n";
    const out = parseTranscriptFile(raw);
    expect(out.segments).toEqual([
      { start: 1, text: "안녕하세요" },
      { start: 5, text: "힙 정렬" },
    ]);
  });

  it("estimates times for plain paragraphs", () => {
    const out = parseTranscriptFile(`${"가".repeat(60)}\n\n${"나".repeat(60)}`);
    expect(out.timed).toBe(false);
    expect(out.segments.map((s) => s.start)).toEqual([0, 10]);
    expect(out.durationSeconds).toBe(20);
  });

  it("splits long text into 2000-char segments", () => {
    const out = parseTranscriptFile("다".repeat(4500));
    expect(out.segments.map((s) => s.text.length)).toEqual([2000, 2000, 500]);
  });

  it("returns nothing for empty files", () => {
    expect(parseTranscriptFile("\n \n").segments).toEqual([]);
  });

  it("detects transcript files by extension or type", () => {
    expect(isTranscriptFile("강의.txt")).toBe(true);
    expect(isTranscriptFile("lecture.SRT")).toBe(true);
    expect(isTranscriptFile("a", "text/plain;charset=utf-8")).toBe(true);
    expect(isTranscriptFile("강의.m4a", "audio/mp4")).toBe(false);
  });
});
