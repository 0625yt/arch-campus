import { describe, expect, it } from "vitest";
import {
  CourseExamProfile,
  ExamItem,
  effectiveExamComposition,
  effectiveExamRequest,
  emptyExamProfile,
  examCoverage,
  matchExamMaterials,
} from "./course-exam";
import { evaluateBoundedArithmetic, verifyArithmeticClaims } from "./exam-arithmetic";
import { examPracticePoints, rubricFeedback } from "./exam-feedback";
import {
  applyInstructionProposal,
  type InstructionProposalT,
  validateInstructionProposal,
} from "./exam-instructions";
import { summarizeExamSkills } from "./exam-progress";
import { selectExamPages } from "./exam-source";
import type { QuizQuestionT } from "./schemas";

const id = "00000000-0000-4000-8000-000000000001";
const cid = "00000000-0000-4000-8000-000000000002";
const notice = "총 20문제입니다. 객관식 50%입니다. 비교 문제의 답안 형식은 추후 공지합니다.";
const proposal: InstructionProposalT = {
  summary: "일부 조건 확인 필요",
  totalPoints: null,
  timeMinutes: null,
  composition: {
    mode: "percent",
    total: 20,
    values: { "multiple-choice": 50, "short-answer": 0, essay: 0 },
  },
  compositionBasis: "unclear",
  additionalRequest: "",
  conditions: [
    {
      quote: "객관식 50%입니다.",
      interpretation: "문항 수인지 배점인지 확인 필요",
      needsClarification: true,
    },
  ],
  items: [
    {
      number: 1,
      label: "비교 문제",
      points: null,
      sourceRequirement: null,
      answerFormat: null,
      cognitiveLevel: "analyze",
      topic: "비교",
      quote: "비교 문제의 답안 형식은 추후 공지합니다.",
    },
  ],
  unresolved: [],
};

describe("instruction interpretation review", () => {
  it("keeps student-facing exam highlights and omits uncertain interpretations", () => {
    const parsed: InstructionProposalT = {
      ...proposal,
      items: [],
      composition: null,
      compositionBasis: "none",
      conditions: [
        {
          category: "global",
          readingRole: "scope",
          quote: "3~6주차",
          interpretation: "3~6주차 강의 자료",
          needsClarification: false,
        },
        {
          category: "global",
          readingRole: "focus",
          quote: "사례 적용 위주",
          interpretation: "사례에 이론 적용",
          needsClarification: false,
        },
        {
          category: "global",
          readingRole: "focus",
          quote: "범위 추후 공지",
          interpretation: "7주차 포함 여부",
          needsClarification: true,
        },
      ],
    };
    const applied = applyInstructionProposal(parsed, []);
    const saved = CourseExamProfile.parse({
      ...emptyExamProfile(),
      noticeHighlights: applied.noticeHighlights,
    });
    expect(saved.noticeHighlights).toEqual({
      scope: "3~6주차 강의 자료",
      focus: "사례에 이론 적용",
      format: "",
    });
    expect(applied.examRequest).not.toContain("7주차");
  });

  it("does not invent a remaining ratio, score, source, or answer format", () => {
    expect(validateInstructionProposal(proposal, notice).length).toBeGreaterThan(1);
    expect(() => applyInstructionProposal(proposal, [])).toThrow("배점");
    expect(() => applyInstructionProposal({ ...proposal, items: [] }, [])).toThrow("비율의 기준");
  });
  it("rejects a proposal citation absent from the professor notice", () => {
    expect(() =>
      validateInstructionProposal(
        { ...proposal, conditions: [{ ...proposal.conditions[0], quote: "서술형 50%입니다." }] },
        notice,
      ),
    ).toThrow("근거");
  });
  it("keeps only scope and format in saved highlights after checking the cited notice", () => {
    const text = "3주차 페이징은 객관식으로 출제합니다.";
    const scoped: InstructionProposalT = {
      ...proposal,
      composition: null,
      compositionBasis: "none",
      conditions: [],
      items: [],
      scopeFormats: [{ scope: "3주차 페이징", format: "객관식", quote: text }],
    };
    expect(validateInstructionProposal(scoped, text)).toEqual([]);
    expect(() => validateInstructionProposal(scoped, notice)).toThrow("근거");
    const applied = applyInstructionProposal(scoped, []);
    expect(applied.noticeHighlights.scopeFormats).toEqual([
      { scope: "3주차 페이징", format: "객관식" },
    ]);
  });
  it("never turns a grade-weight percentage into question counts", () => {
    const p = { ...proposal, items: [], compositionBasis: "points" as const };
    expect(applyInstructionProposal(p, []).examComposition).toBeNull();
    expect(validateInstructionProposal(p, notice).join(" ")).toContain("배점 비율");
  });
  it("lets complete explicit conditions produce editable grounded items", () => {
    const p = {
      ...proposal,
      totalPoints: 3,
      composition: null,
      compositionBasis: "none" as const,
      items: [
        {
          ...proposal.items[0],
          points: 3,
          sourceRequirement: "4주차 1. 읽기",
          answerFormat: "paragraph" as const,
        },
      ],
    };
    expect(
      applyInstructionProposal(p, [{ id, title: "4.1. 읽기.pdf", readable: true }]).items[0],
    ).toMatchObject({
      materialIds: [id],
      points: 3,
      answerFormat: "paragraph",
      cognitiveLevel: "analyze",
    });
  });
});

describe("exam defaults and scoped sources", () => {
  it("combines explicit course and exam requests, and inherits composition only without an override", () => {
    const base = emptyExamProfile();
    const global = {
      mode: "counts" as const,
      total: 10,
      values: { "multiple-choice": 10, "short-answer": 0, essay: 0 },
    };
    const local = {
      mode: "counts" as const,
      total: 2,
      values: { "multiple-choice": 0, "short-answer": 0, essay: 2 },
    };
    const p = {
      ...base,
      defaultRequest: "원문 기반",
      examRequest: "비교 중심",
      questionComposition: global,
    };
    expect(effectiveExamRequest(p)).toContain("원문 기반\n이번 시험의 추가 조건: 비교 중심");
    expect(effectiveExamComposition(p)).toEqual(global);
    expect(effectiveExamComposition({ ...p, examComposition: local })).toEqual(local);
  });
  it("keeps original page numbers and excludes every out-of-range page", () => {
    const text = "=== Page 1 ===\n제외 내용\n=== Page 2 ===\n비교 원리\n=== Page 3 ===\n다른 범위";
    expect(selectExamPages(text, 2, 2)).toBe("=== Page 2 ===\n비교 원리\n");
    expect(() => selectExamPages(text, 2, 4)).toThrow("4쪽");
    expect(() => selectExamPages("페이지 경계가 없는 글", 1, 1)).toThrow("페이지 경계");
  });
  it("uses explicit week metadata when the filename is uninformative", () => {
    expect(
      matchExamMaterials("4주차 1. 읽기", [
        { id, title: "강의 최종.pdf", readable: true, week: 4, unit: "1. 읽기" },
      ]),
    ).toEqual([id]);
  });
  it("rejects foreign range bindings, duplicate material metadata and inconsistent rubric weights", () => {
    const item = ExamItem.parse({
      number: 1,
      label: "개념 비교하기",
      points: 3,
      materialIds: [id],
      answerFormat: "paragraph",
      sourceRequirement: "4주차",
    });
    const p = { ...emptyExamProfile(), totalPoints: 3, items: [item] };
    expect(
      CourseExamProfile.safeParse({
        ...p,
        items: [{ ...item, sourceRanges: [{ materialId: cid, fromPage: 1, toPage: 2 }] }],
      }).success,
    ).toBe(false);
    expect(
      CourseExamProfile.safeParse({
        ...p,
        items: [{ ...item, rubric: [{ id: cid, label: "비교 근거", points: 2 }] }],
      }).success,
    ).toBe(false);
    expect(
      examCoverage(
        { ...p, items: [{ ...item, sourceRanges: [{ materialId: id, fromPage: 1, toPage: 5 }] }] },
        [{ id, title: "자료", readable: true, pageCount: 4 }],
      ).missing,
    ).toHaveLength(1);
  });
});

describe("bounded numeric verification", () => {
  it.each([
    ["0.1+0.2", "0.3"],
    ["2+3*4", "14"],
    ["(3+5)/2", "4"],
    ["2^-3", "0.125"],
    ["1e3/4", "250"],
  ])("evaluates %s with explicit decimal precision", (s, result) =>
    expect(evaluateBoundedArithmetic(s)).toBe(result),
  );
  it.each([
    "import(1)",
    "a=1",
    "[1,2]",
    "2;3",
    "1/0",
    "2^1000000",
    "2^(2^12)",
    "1e100",
    '"x"',
    "x+1",
    "9^0.5",
    `${"(".repeat(20)}1${")".repeat(20)}`,
  ])("rejects unsupported or unbounded arithmetic: %s", (s) =>
    expect(() => evaluateBoundedArithmetic(s)).toThrow(),
  );
  it("does not treat a small nonzero result as zero through absolute tolerance", () => {
    expect(() => verifyArithmeticClaims([{ expression: "1e-11", expected: "0" }], "0")).toThrow(
      "일치",
    );
    expect(() => verifyArithmeticClaims([{ expression: "1e-11", expected: "1e-11" }], "0")).toThrow(
      "실제 답안",
    );
  });
  it("only applies a decimal rounding rule explicitly stated in the question", () => {
    const claim = { expression: "1/3", expected: "0.33", decimalPlaces: 2 };
    expect(
      verifyArithmeticClaims([claim], "0.33", "소수점 둘째 자리까지 반올림하시오.")[0].result,
    ).toBe("0.33");
    expect(() => verifyArithmeticClaims([claim], "0.33", "평균을 구하시오.")).toThrow(
      "명시되지 않은",
    );
  });
  it("rejects wrong computations and a check unrelated to the actual answer", () => {
    expect(() => verifyArithmeticClaims([{ expression: "2+2", expected: "5" }], "5")).toThrow(
      "일치",
    );
    expect(() => verifyArithmeticClaims([{ expression: "2+2", expected: "4" }], "7")).toThrow(
      "실제 답안",
    );
    expect(verifyArithmeticClaims([{ expression: "2+2", expected: "4" }], "결과는 4이다.")).toEqual(
      [{ expression: "2+2", result: "4" }],
    );
  });
});

const rubricQuestion = {
  exam: {
    number: 1,
    points: 5,
    label: "이유와 예시",
    answerFormat: "한 문단",
    sources: [],
    focus: ["이유"],
    checks: ["예시"],
    rubricOrigin: "teacher" as const,
    rubric: [
      { id, label: "이유 설명", points: 3 },
      { id: cid, label: "구체 사례", points: 2 },
    ],
  },
};
describe("criterion feedback", () => {
  it("preserves partial credit with student-answer evidence", () => {
    const f = rubricFeedback(rubricQuestion, "근거를 검토해야 한다.", [
      { criterionId: id, earned: 3, reason: "이유를 설명함", quote: "근거를 검토해야 한다." },
      { criterionId: cid, earned: 0, reason: "사례 누락", quote: "" },
    ]);
    expect(f).toMatchObject({ status: "reviewed", earned: 3, maximum: 5, origin: "teacher" });
  });
  it("withholds scores for missing, duplicate, excessive or fabricated evidence verdicts", () => {
    for (const v of [
      undefined,
      [],
      [
        { criterionId: id, earned: 4, reason: "과다", quote: "이유" },
        { criterionId: cid, earned: 0, reason: "누락", quote: "" },
      ],
      [
        { criterionId: id, earned: 3, reason: "있음", quote: "제출하지 않은 내용" },
        { criterionId: cid, earned: 0, reason: "누락", quote: "" },
      ],
    ])
      expect(rubricFeedback(rubricQuestion, "이유만 작성", v)).toMatchObject({
        status: "unavailable",
        earned: null,
      });
  });
  it("does not turn pending points into zero or a fake full-test score", () => {
    const pending = rubricFeedback(rubricQuestion, "이유", []);
    expect(
      examPracticePoints([
        { correct: true, examPoints: 2 },
        { correct: true, examPoints: 5, rubricFeedback: pending },
      ]),
    ).toEqual({ earned: 2, maximum: 2, pending: 5 });
    expect(rubricFeedback(rubricQuestion, null)).toMatchObject({ status: "reviewed", earned: 0 });
  });
});

describe("assessment skill progress", () => {
  it("counts the latest answer per question and excludes other exams, unattempted and pending criteria", () => {
    const q: QuizQuestionT = {
      id: 1,
      kind: "essay",
      difficulty: "보통",
      topic: "이유와 예시",
      stem: "자료의 원리를 이유와 예시를 들어 설명하시오.",
      answer: "기준 답안",
      explanation: "자료의 이유와 예시를 구분하는 기준입니다.",
      evidence: "원문 근거",
      exam: { ...rubricQuestion.exam, examId: null },
    };
    const result = {
      questionId: 1,
      kind: "essay",
      correct: false,
      answer: "기준",
      submitted: "이유",
      explanation: "해설",
      evidence: "근거",
    };
    const history = [
      { id: "a", quiz_id: "q", created_at: "2026-10-01T00:00:00Z", results: [result] },
      {
        id: "b",
        quiz_id: "q",
        created_at: "2026-10-02T00:00:00Z",
        results: [{ ...result, correct: true }],
      },
    ];
    const items = [
      ExamItem.parse({
        number: 1,
        label: "이유와 예시",
        points: 5,
        answerFormat: "paragraph",
        materialIds: [],
        sourceRequirement: "자료",
      }),
    ];
    expect(
      summarizeExamSkills(items, [{ id: "q", questions: [q] }], history, null)[0],
    ).toMatchObject({ answered: 1, wrong: 0 });
    expect(summarizeExamSkills(items, [{ id: "q", questions: [q] }], history, id)[0].answered).toBe(
      0,
    );
  });
});
