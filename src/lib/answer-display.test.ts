import { describe, expect, it } from "vitest";
import { formatShortAnswer } from "./answer-display";

describe("formatShortAnswer", () => {
  it("lists synonyms after the first answer", () => {
    expect(formatShortAnswer("기아 | 기아 현상 | starvation")).toBe(
      "기아 (기아 현상, starvation도 정답)",
    );
    expect(formatShortAnswer("정답: 임계 구역|critical section")).toBe(
      "임계 구역 (critical section도 정답)",
    );
  });

  it("lists required slots, each with its synonyms", () => {
    expect(formatShortAnswer("상호 배제 & 진행 & 한정 대기")).toBe("상호 배제, 진행, 한정 대기");
    expect(formatShortAnswer("あの|あ & この|こ")).toBe("あの (あ도 정답), この (こ도 정답)");
  });

  it("splits like the grader, keeping digit group commas", () => {
    expect(formatShortAnswer("1,000 | 천")).toBe("1,000 (천도 정답)");
    expect(formatShortAnswer("큐 또는 queue | FIFO")).toBe("큐 (queue, FIFO도 정답)");
  });

  it.each([
    "임계 구역",
    "|x|",
    "2|x| + 1",
    "a || b",
    "a && b",
    "x = a | b",
    "$|x|$",
    "`ls | grep`",
    "&x",
    "P(A|B)",
    "R&D",
    "Q&A",
  ])("leaves %s alone", (answer) => {
    expect(formatShortAnswer(answer)).toBe(answer);
  });
});
