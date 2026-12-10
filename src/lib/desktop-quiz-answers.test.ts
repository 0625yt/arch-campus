import { describe, expect, it } from "vitest";
import { splitDesktopQuizAnswers } from "./desktop-quiz-answers";

const QUESTIONS = "문제\n1. 작업 기억의 한계를 고르세요.\n① 7개 ② 4개 ③ 10개 ④ 무한";

describe("splitDesktopQuizAnswers", () => {
  it("splits at the 정답과 해설 heading", () => {
    const result = splitDesktopQuizAnswers(`${QUESTIONS}\n\n정답과 해설\n1. ② 자료 문장 "..."`);
    expect(result).toEqual({ questions: QUESTIONS, answers: '1. ② 자료 문장 "..."' });
  });

  it("accepts a numbered or colon heading", () => {
    expect(splitDesktopQuizAnswers(`${QUESTIONS}\n2. 정답과 해설:\n1. ②`)?.answers).toBe("1. ②");
    expect(splitDesktopQuizAnswers(`${QUESTIONS}\n정답 및 해설\n1. ②`)?.answers).toBe("1. ②");
  });

  it("does not split on the phrase inside a sentence", () => {
    expect(splitDesktopQuizAnswers("정답과 해설은 문제를 푼 뒤에 보세요.\n1. 문제")).toBeNull();
  });

  it("returns null when there is nothing on one side", () => {
    expect(splitDesktopQuizAnswers("이 자료로는 문제를 만들기 어려워요")).toBeNull();
    expect(splitDesktopQuizAnswers(`${QUESTIONS}\n정답과 해설\n`)).toBeNull();
  });
});
