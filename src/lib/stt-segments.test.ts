import { describe, expect, it } from "vitest";
import { estimateAudioCost, MODELS, parseTranscriptionResponse } from "./claude";
import { textToEvenSegments, wordsToSegments } from "./stt-segments";

// Shape observed from gemini-transcribe-1 with wordTimestamp on (live probe 2026-12-18).
const RESPONSE = {
  candidates: [
    {
      finishReason: "STOP",
      content: {
        parts: [
          {
            text: "안녕하세요, 여러분. 오늘은 스택을 배웁니다.",
            audioTranscription: {
              text: "안녕하세요, 여러분. 오늘은 스택을 배웁니다.",
              words: [
                { word: "안녕하세요,", startOffset: "0.040s", endOffset: "1.080s" },
                { word: "여러분.", startOffset: "1.080s", endOffset: "1.840s" },
                { word: "오늘은", startOffset: "2s", endOffset: "2.400s" },
                { word: "스택을", startOffset: "2.400s", endOffset: "3s" },
                { word: "배웁니다.", startOffset: "3s", endOffset: "3.600s" },
              ],
            },
          },
          {
            text: "이 부분은 시험에 나옵니다.",
            audioTranscription: {
              text: "이 부분은 시험에 나옵니다.",
              words: [
                { word: "이", startOffset: "11s", endOffset: "11.2s" },
                { word: "부분은", startOffset: "11.2s" },
                { word: "시험에", startOffset: "11.6s" },
                { word: "나옵니다.", startOffset: "12.1s" },
              ],
            },
          },
        ],
      },
    },
  ],
  usageMetadata: { promptTokenCount: 1136, candidatesTokenCount: 167 },
};

describe("parseTranscriptionResponse", () => {
  it("reads timed words, text and usage from the transcribe model", () => {
    const parsed = parseTranscriptionResponse(RESPONSE);
    expect(parsed.words).toHaveLength(9);
    expect(parsed.words[0]).toEqual({ text: "안녕하세요,", start: 0.04 });
    expect(parsed.words[2].start).toBe(2);
    expect(parsed.text).toContain("시험에 나옵니다");
    expect(parsed.finishReason).toBe("STOP");
    expect(parsed.usage).toMatchObject({ inputTokens: 1136, outputTokens: 167 });
  });

  it("falls back to plain text when no word timings are returned", () => {
    const parsed = parseTranscriptionResponse({
      candidates: [
        { content: { parts: [{ text: "그냥 글", audioTranscription: { text: "그냥 글" } }] } },
      ],
    });
    expect(parsed.words).toEqual([]);
    expect(parsed.text).toBe("그냥 글");
  });

  it("keeps text from parts that came back without word timings", () => {
    const parsed = parseTranscriptionResponse({
      candidates: [
        {
          content: {
            parts: [
              {
                text: "첫 문장.",
                audioTranscription: {
                  words: [
                    { word: "첫", startOffset: "5s" },
                    { word: "문장.", startOffset: "5.5s" },
                  ],
                },
              },
              { text: "시각 없는 문장.", audioTranscription: { text: "시각 없는 문장." } },
              {
                text: "끝.",
                audioTranscription: { words: [{ word: "끝.", startOffset: "20s" }] },
              },
            ],
          },
        },
      ],
    });
    expect(parsed.words.map((w) => w.text)).toEqual(["첫", "문장.", "시각 없는 문장.", "끝."]);
    expect(parsed.words[2].start).toBe(5.5);
  });

  it("never turns odd usage fields into NaN", () => {
    const parsed = parseTranscriptionResponse({
      usageMetadata: { promptTokenCount: "abc", candidatesTokenCount: -3 },
    });
    expect(parsed.usage).toMatchObject({ inputTokens: 0, outputTokens: 0, cacheReadTokens: 0 });
  });

  it("survives an empty or malformed body", () => {
    expect(parseTranscriptionResponse(null).text).toBe("");
    expect(parseTranscriptionResponse({ candidates: [{}] }).words).toEqual([]);
  });
});

describe("wordsToSegments", () => {
  it("splits on long pauses and keeps segment start times", () => {
    const { words } = parseTranscriptionResponse(RESPONSE);
    const segments = wordsToSegments(words, 45);
    expect(segments).toEqual([
      { start: 0, text: "안녕하세요, 여러분. 오늘은 스택을 배웁니다." },
      { start: 11, text: "이 부분은 시험에 나옵니다." },
    ]);
  });

  it("never lets a bad offset move time backwards or past the recording", () => {
    const segments = wordsToSegments(
      [
        { text: "a".repeat(30), start: 10 },
        { text: "끝났습니다.", start: 12 },
        { text: "b".repeat(30), start: 3 },
        { text: "마지막입니다.", start: 9999 },
      ],
      60,
    );
    const starts = segments.map((s) => s.start);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    expect(starts[0]).toBe(10);
    expect(starts.every((at) => at <= 60)).toBe(true);
  });

  it("caps very long unpunctuated runs", () => {
    const words = Array.from({ length: 200 }, (_, i) => ({ text: "말소리", start: i * 0.3 }));
    const segments = wordsToSegments(words, 120);
    expect(segments.length).toBeGreaterThan(1);
    expect(segments.every((s) => s.text.length <= 230)).toBe(true);
  });
});

describe("textToEvenSegments", () => {
  it("spreads sentences over the recording in order", () => {
    const segments = textToEvenSegments(`${"가".repeat(200)}. ${"나".repeat(200)}.`, 600);
    expect(segments[0].start).toBe(0);
    expect(segments[1].start).toBeGreaterThan(200);
    expect(segments[1].start).toBeLessThanOrEqual(600);
  });
});

describe("Gemini Transcribe 1 pricing", () => {
  it("bills $1.25 per 1M audio tokens and $7.50 per 1M output tokens", () => {
    const usage = {
      inputTokens: 1_000_000,
      outputTokens: 1_000_000,
      cacheReadTokens: 0,
      cacheCreationTokens: 0,
    };
    expect(estimateAudioCost(usage, MODELS.geminiTranscribe1, 1_000_000)).toBeCloseTo(8.75, 5);
  });

  it("costs about $0.19 for one hour of lecture audio", () => {
    // 25 audio tokens/s measured; ~10.5K output tokens for an hour of Korean speech.
    const usage = {
      inputTokens: 90_000,
      outputTokens: 10_500,
      cacheReadTokens: 0,
      cacheCreationTokens: 0,
    };
    const cost = estimateAudioCost(usage, MODELS.geminiTranscribe1, 90_000);
    expect(cost).toBeGreaterThan(0.18);
    expect(cost).toBeLessThan(0.2);
  });
});
