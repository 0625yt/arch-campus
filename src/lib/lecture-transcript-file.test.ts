import { describe, expect, it } from "vitest";
import {
  decodeTranscriptBytes,
  isTranscriptFile,
  normalizeUploadedTranscript,
  parseTranscriptFile,
} from "./lecture-recording";
import { maskPersonalInfo } from "./sanitize";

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

  it("does not read a ratio at the start of a line as a time", () => {
    const out = parseTranscriptFile(
      "용액은 이렇게 섞어요.\n1:30 비율로 물을 넣습니다.\n그다음은\n1:30 비율로 다시 희석해요.",
    );
    expect(out.timed).toBe(false);
    expect(out.segments.map((s) => s.text).join(" ")).toContain("1:30 비율로 다시");
  });

  it("still reads lines that each start with a bare time", () => {
    const out = parseTranscriptFile("0:05 큐를 볼게요\n0:40 먼저 들어온 게\n1:30 비율로 섞어요");
    expect(out.segments.map((s) => s.start)).toEqual([5, 40, 90]);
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

  it("drops a ClovaNote title/date header instead of reading it as a time", () => {
    const raw =
      "자료구조 3주차\n2026.12.10 오후 2:03\n\n참석자 1 00:00\n하나\n\n참석자 1 00:45\n둘\n\n참석자 2 01:10\n셋";
    const out = parseTranscriptFile(raw);
    expect(out.segments).toEqual([
      { start: 0, text: "하나" },
      { start: 45, text: "둘" },
      { start: 70, text: "셋" },
    ]);
  });

  it("keeps ratios like 1:1 and 2:3 as text", () => {
    const raw = "[00:00] 시작\n1:1 대응이란 뜻이에요\n[00:30] 다음\n2:3 비율";
    const out = parseTranscriptFile(raw);
    expect(out.segments).toEqual([
      { start: 0, text: "시작 1:1 대응이란 뜻이에요" },
      { start: 30, text: "다음 2:3 비율" },
    ]);
  });

  it("parses VTT with metadata, notes, voice tags and numeric speech", () => {
    const raw =
      "WEBVTT - 강의\nKind: captions\n\nNOTE 이건 메모\n\n00:01.000 --> 00:03.000\n<v 교수>안녕하세요</v>\n\n00:04.000 --> 00:09.000\n3\n";
    const out = parseTranscriptFile(raw);
    expect(out.segments).toEqual([
      { start: 1, text: "안녕하세요" },
      { start: 4, text: "3" },
    ]);
    expect(out.durationSeconds).toBeGreaterThanOrEqual(9);
  });

  it("marks oversized text as truncated", () => {
    const raw = Array.from(
      { length: 6000 },
      (_, i) => `[${Math.floor(i / 60)}:${String(i % 60).padStart(2, "0")}] 말`,
    ).join("\n");
    expect(parseTranscriptFile(raw).truncated).toBe(true);
  });

  it("decodes EUC-KR files", () => {
    const eucKr = new Uint8Array([0xb0, 0xad, 0xc0, 0xc7]); // "강의"
    expect(decodeTranscriptBytes(eucKr.buffer)).toBe("강의");
  });

  it("never cuts an emoji between two segments", () => {
    const text = `${"가".repeat(1999)}[x]${"나".repeat(1996)}📚`;
    const out = normalizeUploadedTranscript([{ start: 0, text }], (value) => value);
    expect(out?.map((s) => s.text).join("")).toBe(text);
    for (const s of out ?? []) expect(s.text).not.toMatch(/[\uD800-\uDBFF]$/);
  });

  it("masks phone numbers split across segment boundaries and re-splits", () => {
    const head = `${"가".repeat(1995)}010-1`;
    const out = normalizeUploadedTranscript(
      [
        { start: 0, text: head.slice(0, 2000) },
        { start: 0, text: `${head.slice(2000)}234-5678 끝` },
      ],
      (t) => t.replace(/01[016789]-?\d{3,4}-?\d{4}/g, "[masked-phone]"),
    );
    expect(out?.map((s) => s.text).join("")).toContain("[masked-phone]");
    expect(out?.every((s) => s.text.length <= 2000)).toBe(true);
  });

  it("keeps a mask whole where a long segment is cut", () => {
    const out = normalizeUploadedTranscript(
      [{ start: 0, text: `${"가".repeat(1995)}010-1234-5678입니다` }],
      maskPersonalInfo,
    );
    expect(out?.map((s) => s.text)).toEqual(["가".repeat(1995), "[masked-phone]입니다"]);
  });

  it.each([
    [["제 번호는 010-0000", "-0000이에요"]],
    [["제 번호는 010-1234", "-5678이에요"]],
    [["제 번호는 010", "1234", "5678이에요"]],
    [["제 번호는 010 1234", "5678이에요"]],
  ])("masks a phone number split over segments: %j", (pieces) => {
    const out = normalizeUploadedTranscript(
      pieces.map((text, i) => ({ start: i * 5, text })),
      maskPersonalInfo,
    );
    const text = out?.map((s) => s.text).join(" ");
    expect(text).toContain("[masked-phone]");
    expect(text).toContain("이에요");
    expect(text).not.toMatch(/\d{3}/);
  });

  it.each<[string[], string[]]>([
    [
      ["번호 010-1234", "-5678. 990230-1234567입니다"],
      ["번호 [masked-phone]", ". [masked-rrn]입니다"],
    ],
    [
      ["번호 010-1234", "-5678 1. 010-9876-5432입니다"],
      ["번호 [masked-phone]", "1. [masked-phone]입니다"],
    ],
    [
      ["연락처 010-1234-5678.", "123@example.com으로"],
      ["연락처 [masked-phone].", "[masked-email]으로"],
    ],
    [
      ["전화 010-1234", "-5678. 010-2222", "-3333입니다"],
      ["전화 [masked-phone]", ". [masked-phone]", "입니다"],
    ],
    [
      ["전화 010-12", "34-56", "78입니다"],
      ["전화 [masked-phone]", "입니다"],
    ],
    [
      ["연도 2026", "2027", "123쪽입니다"],
      ["연도 2026", "2027", "123쪽입니다"],
    ],
    [
      ["학번 2027123456", "3번"],
      ["학번 [masked-studentid]", "3번"],
    ],
    [
      ["2진수 010", "1011", "0101 더하기"],
      ["2진수 010", "1011", "0101 더하기"],
    ],
    [
      ["번호 010-1234", "-5678 10:30 시작"],
      ["번호 [masked-phone]", "10:30 시작"],
    ],
    [
      ["번호 010-1234", "-5678 1,000,000원"],
      ["번호 [masked-phone]", "1,000,000원"],
    ],
    [
      ["예제 1.", "010-1234-5678입니다"],
      ["예제 1.", "[masked-phone]입니다"],
    ],
    [
      ["코드 010-12", "34. 2026년 개정"],
      ["코드 010-12", "34. 2026년 개정"],
    ],
    [
      ["2진수 010 10", "11 0101을 변환"],
      ["2진수 010 10", "11 0101을 변환"],
    ],
    [
      ["계산 010123", "- 4567 = 5556"],
      ["계산 010123", "- 4567 = 5556"],
    ],
    [
      ["전화 010-1234-5", "010 010-1234-5678"],
      ["전화 [masked-phone]", "[masked-phone]"],
    ],
  ])("takes only the number out of %j", (pieces, expected) => {
    const out = normalizeUploadedTranscript(
      pieces.map((text, i) => ({ start: i * 5, text })),
      maskPersonalInfo,
    );
    expect(out?.map((s) => s.text)).toEqual(expected);
  });

  it("leaves years, pages and counts next to each other alone", () => {
    const pieces = ["이 책은 2024", "133쪽을 보세요. 답은 12", "3번이에요"];
    const out = normalizeUploadedTranscript(
      pieces.map((text, i) => ({ start: i * 5, text })),
      maskPersonalInfo,
    );
    expect(out?.map((s) => s.text)).toEqual(pieces);
  });

  it("accepts a single SRT cue and a single ClovaNote speaker block as timed", () => {
    const srt = parseTranscriptFile("1\n00:00:02,000 --> 00:00:05,000\n한 줄\n");
    expect(srt).toMatchObject({ timed: true, segments: [{ start: 2, text: "한 줄" }] });
    const clova = parseTranscriptFile("참석자 1 00:07\n짧은 녹음");
    expect(clova).toMatchObject({ timed: true, segments: [{ start: 7, text: "짧은 녹음" }] });
  });

  it("reads bracket times with fractions", () => {
    const out = parseTranscriptFile("[00:01.000] 하나\n[00:02.500] 둘");
    expect(out.segments.map((s) => s.start)).toEqual([1, 2]);
  });

  it("keeps HTML examples in plain text and Kind: inside cues", () => {
    const plain = parseTranscriptFile("<b>굵게</b> 태그 설명");
    expect(plain.segments[0].text).toBe("<b>굵게</b> 태그 설명");
    const vtt = parseTranscriptFile("WEBVTT\n\n00:01.000 --> 00:02.000\nKind: 종류라는 뜻\n");
    expect(vtt.segments[0].text).toBe("Kind: 종류라는 뜻");
  });

  it("joins same-second cues with a space so words do not fuse", () => {
    const out = normalizeUploadedTranscript(
      [
        { start: 1, text: "Do not" },
        { start: 1, text: "delete" },
      ],
      (t) => t,
    );
    expect(out?.[0].text).toBe("Do not delete");
  });

  it("rejects oversized input before masking", () => {
    const big = Array.from({ length: 201 }, () => ({ start: 0, text: "가".repeat(2000) }));
    expect(
      normalizeUploadedTranscript(big, () => {
        throw new Error("masked");
      }),
    ).toBeNull();
  });
});
