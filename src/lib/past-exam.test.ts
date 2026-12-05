import { expect, it } from "vitest";
import {
  assertPastExamSource,
  canShufflePastChoices,
  isBarePastOx,
  PAST_EXAM_WATERMARK,
  pastExamCorrect,
  pastWrittenReference,
  readNumberedPastExam,
  shufflePastExam,
} from "./past-exam";
import { ExamExtractOutput } from "./schemas";

const question = (n: number) =>
  `문항 ${n}. 다섯 번째 선택지를 포함해 옳은 답을 고르시오.\n① 첫째 ② 둘째 ③ 셋째 ④ 넷째 ⑤ 다섯째\n[정답] ⑤ [해설] 다섯 번째 보기가 자료의 정답이다.\n`;
it("preserves all five choices and a correct fifth answer without AI", () => {
  const r = readNumberedPastExam(`=== Page 1 ===\n${question(1)}`)!;
  expect(ExamExtractOutput.safeParse(r).success).toBe(true);
  expect(r.questions[0].choices).toHaveLength(5);
  expect(r.questions[0].answer).toBe("E");
  expect(r.totalQuestions).toBe(1);
});
it("deduplicates OCR supplements on a page but retains restarted numbers on other pages", () => {
  const r = readNumberedPastExam(
    `=== Page 1 ===\n${question(1)}[원문 텍스트 보강]\n${question(1)}=== Page 2 ===\n${question(1)}`,
  )!;
  expect(r.questions).toHaveLength(2);
  expect(r.questions.map((q) => q.sourcePageNum)).toEqual([1, 2]);
});
it("preserves multiple correct answers and requires the entire answer set", () => {
  const r = readNumberedPastExam(question(1).replace("[정답] ⑤", "[정답] ①, ③, ⑤"))!;
  expect(r.questions[0].answer).toBe("A, C, E");
  expect(pastExamCorrect("E, A, C", "A, C, E")).toBe(true);
  expect(pastExamCorrect("A, C", "A, C, E")).toBe(false);
  expect(pastExamCorrect("A, C, D, E", "A, C, E")).toBe(false);
});
it("supports short and essay source answers and does not invent an absent answer", () => {
  const r = readNumberedPastExam(
    "문항 1. 다음 빈칸의 단어를 쓰시오.\n[정답] 소통\n[해설] 이 문장의 핵심 단어이다.\n문항 2. 인간 사고의 역할을 한 문단으로 설명하시오.\n[정답] 근거를 평가하여 주장을 구성한다.\n[해설] 원문에 제시된 설명을 참조한다.",
  )!;
  expect(r.questions.map((q) => q.kind)).toEqual(["short-answer", "essay"]);
  expect(r.questions[0].answer).toBe("소통");
  expect(readNumberedPastExam(question(1).replace(/\[정답\][\s\S]*/, ""))).toBeNull();
});
it("caps a large collection explicitly while counting all original questions", () => {
  const r = readNumberedPastExam(Array.from({ length: 115 }, (_, i) => question(i + 1)).join(""))!;
  expect(r.questions).toHaveLength(100);
  expect(r.totalQuestions).toBe(115);
  expect(r.truncated).toBe(true);
  expect(r.watermark).toBe(PAST_EXAM_WATERMARK);
});
it("keeps answer identities and source text intact while shuffling", () => {
  const q = readNumberedPastExam(question(1))!.questions[0];
  const result = shufflePastExam([q, { ...q, id: 2 }], { questions: true, choices: true }, () => 0);
  expect(result.map((q) => q.id)).toEqual([2, 1]);
  expect(result[0].choices?.map((c) => c.key)).not.toEqual(q.choices?.map((c) => c.key));
  expect(result[0].choices?.find((c) => c.key === "E")?.text).toBe(q.choices?.[4].text);
  expect(result[0].answer).toBe("E");
  expect(q.choices?.[0].key).toBe("A");
  expect(canShufflePastChoices({ ...q, stem: "①과 ②에 대한 설명으로 옳은 것은?" })).toBe(false);
  expect(
    shufflePastExam(
      [{ ...q, stem: "①과 ②에 대한 설명" }],
      { questions: true, choices: true },
      () => 0,
    )[0].choices,
  ).toEqual(q.choices);
});

it("does not merge distinct questions with the same prefix and source number", () => {
  const prefix =
    "아래 제시된 다섯 항목의 진위 판단 기준을 적용한 결과에 대해 다음 질문에 답하시오.";
  const r = readNumberedPastExam(
    question(1).replace("다섯 번째 선택지를 포함해 옳은 답을 고르시오.", `${prefix} 참인 것은?`) +
      question(1).replace(
        "다섯 번째 선택지를 포함해 옳은 답을 고르시오.",
        `${prefix} 거짓인 것은?`,
      ),
  );
  expect(r?.questions).toHaveLength(2);
});
it("rejects missing fifth choices and fabricated source content", () => {
  const r = readNumberedPastExam(question(1))!;
  expect(() =>
    assertPastExamSource(
      [{ ...r.questions[0], choices: r.questions[0].choices!.slice(0, 4) }],
      question(1),
    ),
  ).toThrow();
  expect(() =>
    assertPastExamSource(
      [{ ...r.questions[0], stem: "원문에 없는 새로운 질문으로 바꿨다." }],
      question(1),
    ),
  ).toThrow();
});

it("preserves Korean letter-labelled multiple selection instead of misclassifying it as short answer", () => {
  const r = readNumberedPastExam(
    "문항 1. 옳은 명제를 있는 대로 고르시오. <보기>\nㄱ. 첫 명제는 옳다. ㄴ. 둘째 명제는 옳다. ㄷ. 셋째 명제는 틀리다. ㄹ. 넷째 명제는 옳다.\n[정답] ㄱ, ㄴ, ㄹ [해설] 첫째, 둘째, 넷째 명제가 옳은 명제다.",
  )!;
  expect(r.questions[0].kind).toBe("multiple-choice");
  expect(r.questions[0].choices).toHaveLength(4);
  expect(r.questions[0].answer).toBe("A, B, D");
  expect(r.questions[0].choices?.[3].sourceLabel).toBe("ㄹ");
});

it("retains the reasoning reference for hybrid O/X essays", () => {
  const q = {
    ...readNumberedPastExam(question(1))!.questions[0],
    kind: "essay" as const,
    answer: "X (거짓)",
    explanation: "논리적 모순을 요구하므로 거짓이다.",
  };
  expect(pastWrittenReference(q)).toBe("X (거짓)\n논리적 모순을 요구하므로 거짓이다.");
  expect(isBarePastOx("X")).toBe(true);
  expect(isBarePastOx("X (논리적 모순이므로)")).toBe(false);
});
