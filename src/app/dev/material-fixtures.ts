// Shared example data for the dev preview routes. Not used in production.
import type { CoreSummaryT } from "@/lib/core-summary";
import type { ExtractedExamView, QuizSolveView } from "@/lib/data/quizzes";
import type { SummarizeOutputT } from "@/lib/schemas";

export const MATERIAL_ID = "00000000-0000-4000-8000-000000000001";
export const COURSE_COLOR = "#7657d6";

export const demoSummary: SummarizeOutputT = {
  leadSentence:
    "기억은 한 번에 저장되는 기록이 아니라, 주의를 기울여 부호화하고 간격을 두고 다시 꺼낼 때 오래 남는 과정입니다.",
  blocks: [
    {
      type: "h2",
      content: "기억이 만들어지는 세 단계",
      sourcePage: 2,
    },
    {
      type: "para",
      content:
        "학습한 정보는 부호화, 저장, 인출의 순서로 처리됩니다. 처음 이해할 때 기존 지식과 연결하고, 나중에 단서 없이 떠올려 보는 과정이 기억을 더 단단하게 만듭니다.",
      sourcePage: 2,
    },
    {
      type: "bullets",
      items: ["작업 기억은 용량이 작아 내용을 의미 있는 덩어리로 묶어야 합니다."],
      sourcePage: 3,
    },
    {
      type: "bullets",
      items: ["한 번에 몰아보기보다 학습 사이에 간격을 두면 장기 기억이 오래 유지됩니다."],
      sourcePage: 5,
    },
    {
      type: "bullets",
      items: ["다시 읽기보다 스스로 답을 꺼내 보는 인출 연습이 이해 상태를 정확히 보여줍니다."],
      sourcePage: 6,
    },
    {
      type: "h2",
      content: "효율적인 복습 설계",
      sourcePage: 5,
    },
    {
      type: "callout",
      tone: "tip",
      content:
        "추천 루틴: 수업 직후 10분 정리 → 다음 날 핵심 질문 3개에 답하기 → 3일 뒤 문제 풀기 → 일주일 뒤 틀린 개념만 다시 확인하기.",
      sourcePage: 7,
    },
    {
      type: "para",
      content:
        "학습 난이도를 조금씩 섞는 교차 연습은 당장은 더 어렵게 느껴지지만, 어떤 개념을 언제 적용해야 하는지 구분하는 힘을 길러 시험 상황의 전이를 높입니다.",
      sourcePage: 8,
    },
  ],
  keywords: ["부호화", "작업 기억", "간격 효과", "인출 연습", "교차 연습"],
  reviewSpots: [
    {
      title: "간격 효과와 인출 연습의 차이",
      why: "복습 시점과 복습 방식의 차이를 구분해 설명할 수 있어야 응용 문제를 풀 수 있어요.",
    },
    {
      title: "작업 기억의 한계",
      why: "인지 부하가 커질 때 내용을 묶고 외부 단서를 활용하는 이유를 다시 확인해 보세요.",
    },
  ],
  watermark: "이 자료는 학습 보조용이며 원문과 함께 검토해야 학습이 완성돼요.",
};

export const demoCoreSummary: CoreSummaryT = {
  overview:
    "배운 내용을 오래 기억하려면 처음 이해할 때 연결하고, 시간이 지난 뒤 스스로 떠올려 보세요.",
  sections: [
    {
      title: "기억의 시작",
      points: [
        "새 정보는 이미 아는 내용과 연결하면 이해하기 쉬워요.",
        "작업 기억은 용량이 작아 비슷한 내용을 묶어야 해요.",
      ],
      details: [],
      pages: [2, 3],
    },
    {
      title: "오래 기억하는 복습",
      points: [
        "복습에 간격을 두고 답을 보지 않은 채 떠올려 보세요.",
        "교차 연습은 어떤 상황에 어떤 개념을 써야 하는지 익히는 방법이에요.",
      ],
      details: ["다시 읽기와 인출 연습을 구분해 보세요."],
      pages: [5, 7, 8],
    },
  ],
  review: ["간격을 두는 것과 답을 떠올리는 것은 각각 어떤 도움이 되나요?"],
};

export const quizSets = [
  {
    difficulty: "보통",
    questionCount: 10,
    age: "오늘",
    title: "기억 체계 핵심 개념 점검",
    result: "최근 8/10 · 2회 풀이",
    wrongCount: 2,
  },
  {
    difficulty: "어려움",
    questionCount: 8,
    age: "어제",
    title: "학습 전략 적용 사례",
    result: "최근 6/8 · 1회 풀이",
    wrongCount: 1,
  },
  {
    difficulty: "쉬움",
    questionCount: 12,
    age: "3일 전",
    title: "용어와 정의 빠른 복습",
    result: "아직 안 풀었어요",
    wrongCount: 0,
  },
] as const;

export const demoQuiz: QuizSolveView = {
  id: "00000000-0000-4000-8000-000000000002",
  materialId: MATERIAL_ID,
  courseId: "00000000-0000-4000-8000-000000000003",
  courseName: "인지심리학",
  title: "기억과 학습 전략 핵심 점검",
  difficulty: "보통",
  watermark: "이 문제는 학습 보조용이며 원문과 함께 검토해야 학습이 완성돼요.",
  total: 10,
  generationQuality: null,
  questions: Array.from({ length: 10 }, (_, index) => ({
    id: index + 1,
    kind: "multiple-choice" as const,
    difficulty: index < 3 ? "쉬움" : index < 8 ? "보통" : "어려움",
    topic: index < 5 ? "기억 과정" : "복습 전략",
    stem:
      index === 0
        ? "다시 읽기보다 스스로 답을 떠올리는 연습이 장기 기억에 도움이 되는 이유는 무엇인가요?"
        : `${index + 1}번째 학습 상황에서 가장 알맞은 기억 전략을 고르세요.`,
    choices:
      index === 0
        ? [
            { key: "A" as const, text: "정보를 알아보는 익숙함만 높이기 때문에" },
            { key: "B" as const, text: "단서 없이 정보를 꺼내는 경로를 강화하기 때문에" },
            { key: "C" as const, text: "한 번에 더 많은 내용을 읽을 수 있기 때문에" },
            { key: "D" as const, text: "복습 간격을 완전히 없앨 수 있기 때문에" },
          ]
        : [
            { key: "A" as const, text: "한 번에 몰아서 다시 읽기" },
            { key: "B" as const, text: "간격을 두고 스스로 설명하기" },
            { key: "C" as const, text: "답을 보면서 그대로 옮겨 적기" },
            { key: "D" as const, text: "틀린 개념도 같은 비중으로 반복하기" },
          ],
    hint: "기억을 꺼내는 행동 자체가 학습에 주는 영향을 떠올려 보세요.",
  })),
};

export const demoExam: ExtractedExamView = {
  materialId: "00000000-0000-4000-8000-000000000004",
  courseId: null,
  quizId: "00000000-0000-4000-8000-000000000004",
  title: "2025학년도 인지심리학 중간고사 — 기출 추출",
  watermark: "이 자료는 학습 보조용이며 반드시 본인이 검토·수정해야 합니다.",
  createdAt: "2026-07-23T09:00:00.000Z",
  questions: [
    {
      id: 1,
      kind: "multiple-choice",
      stem: "다음 중 작업 기억의 특성을 가장 정확하게 설명한 것은?",
      choices: [
        { key: "A", text: "정보를 무제한으로 영구 저장하는 체계이다." },
        { key: "B", text: "현재 처리 중인 정보를 잠시 유지하며 용량에 한계가 있다." },
        { key: "C", text: "의식적인 주의 없이 모든 감각 정보를 장기간 보존한다." },
        { key: "D", text: "한 번 저장된 정보는 간섭의 영향을 받지 않는다." },
      ],
      answer: "B",
      explanation:
        "작업 기억은 현재 과제에 필요한 정보를 짧게 유지하고 조작하는 체계이며, 처리할 수 있는 정보의 양이 제한되어 있다.",
      sourcePageNum: 3,
      sourceQuote:
        "1. 다음 중 작업 기억의 특성을 가장 정확하게 설명한 것은? 정답 B. 작업 기억은 현재 처리 중인 정보를 잠시 유지하며 용량에 한계가 있다.",
      needsManualCheck: false,
      answerSource: "material",
    },
    {
      id: 2,
      kind: "short-answer",
      stem: "학습한 내용을 답을 보지 않고 스스로 떠올려 보는 복습 방법을 쓰시오.",
      answer: "인출 연습",
      explanation:
        "인출 연습은 기억에서 정보를 직접 꺼내는 과정을 반복해 인출 경로를 강화하는 방법이다.",
      sourcePageNum: 5,
      sourceQuote:
        "2. 학습한 내용을 답을 보지 않고 스스로 떠올려 보는 복습 방법을 쓰시오. 정답: 인출 연습.",
      needsManualCheck: false,
      answerSource: "material",
    },
    {
      id: 3,
      kind: "essay",
      stem: "간격 효과와 인출 연습을 함께 활용한 일주일 복습 계획을 서술하시오.",
      answer:
        "수업 직후 핵심을 정리하고, 다음 날과 3일 뒤에는 자료를 덮은 채 핵심 질문에 답한다. 일주일 뒤에는 틀린 개념만 다시 인출해 확인한다.",
      explanation: null,
      sourcePageNum: 7,
      sourceQuote: "3. 간격 효과와 인출 연습을 함께 활용한 일주일 복습 계획을 서술하시오.",
      needsManualCheck: true,
      answerSource: "ai",
    },
  ],
};
