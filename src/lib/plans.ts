/**
 * Plan names, prices and limits shown on /plans and the landing page.
 * Payment is not open yet (beta is free). Prices are the planned ones from
 * the 2026-12-13 pricing review; change them here only.
 * PLAN_LIMITS is what the server enforces (lib/plan-quota.ts) once BETA_FREE is false; the
 * copy below must say the same numbers (plans.test.ts checks it).
 */

export type PlanId = "free" | "plus" | "max";
export type Billing = "month" | "semester";

export interface Plan {
  id: PlanId;
  name: string;
  /** Where the plan works, in one short line. */
  where: string;
  /** Monthly price in KRW with arch's AI. 0 for free. */
  month: number;
  /** Price for one semester (4 months) in KRW with arch's AI. */
  semester: number;
  /**
   * Own-AI plan (owner decision 12/13 19:12): the PC app runs summaries, questions and quizzes on
   * the student's own AI without arch limits; arch's AI on phone/iPad/web gets half the limits.
   * Connecting itself is free on every plan.
   */
  byoMonth: number;
  byoSemester: number;
  /** "이런 학생에게 추천해요" line. */
  forWho: string;
  /** Shown above the list when the plan includes the one before it. */
  includes?: string;
  /** Shared by both prices. */
  features: readonly string[];
  /** arch's AI limits. The same with or without a subscription, on every device. */
  archAi: readonly string[];
  /** Replaces archAi on the own-AI price: own AI on the PC plus half of arch's limits elsewhere. */
  ownAi: readonly string[];
}

/** What one unit is: see docs/AI-OPERATIONS.md. */
export type PlanMeter =
  | "material"
  | "summary"
  | "question"
  | "chat"
  | "grade"
  | "helper"
  | "exam_prep"
  | "transcript";

export interface PlanLimits {
  month: Record<PlanMeter, number>;
  /** Only chat questions have a daily cap. */
  chatPerDay: number | null;
  /** Transcription of recordings, minutes per month. */
  lectureMinutes: number;
  /** Book-review drafts and draft checks are part of Max only. */
  draftHelpers: boolean;
}

export const PLAN_LIMITS: Record<PlanId, PlanLimits> = {
  free: {
    month: {
      material: 2,
      summary: 2,
      question: 10,
      chat: 15,
      grade: 10,
      helper: 0,
      exam_prep: 0,
      transcript: 2,
    },
    chatPerDay: null,
    lectureMinutes: 0,
    draftHelpers: false,
  },
  plus: {
    month: {
      material: 50,
      summary: 50,
      question: 300,
      chat: 250,
      grade: 80,
      helper: 5,
      exam_prep: 6,
      transcript: 12,
    },
    chatPerDay: 40,
    lectureMinutes: 180,
    draftHelpers: false,
  },
  max: {
    month: {
      material: 100,
      summary: 100,
      question: 800,
      chat: 400,
      grade: 200,
      helper: 10,
      exam_prep: 10,
      transcript: 30,
    },
    chatPerDay: 70,
    lectureMinutes: 420,
    draftHelpers: true,
  },
};

/** Uploads, transcription and transcript notes stay the same on the own-AI price. */
const HALVED: readonly PlanMeter[] = [
  "summary",
  "question",
  "chat",
  "grade",
  "helper",
  "exam_prep",
];

export function planLimits(plan: PlanId, ownAi = false): PlanLimits {
  const base = PLAN_LIMITS[plan];
  if (!ownAi || plan === "free") return base;
  const month = { ...base.month };
  for (const meter of HALVED) month[meter] = Math.ceil(month[meter] / 2);
  return {
    ...base,
    month,
    chatPerDay: base.chatPerDay === null ? null : Math.ceil(base.chatPerDay / 2),
  };
}

export const SEMESTER_MONTHS = 4;

/**
 * True until billing opens. Every paid CTA then says the beta is free, and plan limits are
 * recorded but never block anyone.
 */
export const BETA_FREE = true;

/** Own AI runs only in the Mac/Windows PC app (it drives the student's own CLI or key). */
export const OWN_AI_WHERE =
  "AI 구독이 있으면 PC 앱(Mac·Windows)에서는 내 AI로 한도 없이 만들고, 휴대폰·아이패드·웹에서는 arch의 AI를 절반 한도로 써요. 그래서 더 싸요.";

/*
 * Limits per month. Costs and margins: docs/research/2026-12-18-heavy-limits (heavy users, 12/18)
 * on top of docs/research/2026-12-13-pricing (plans v3). Re-practising saved questions is unlimited:
 * multiple-choice and exam-paper formats are graded in code; written answers use the AI grading
 * allowance (per question) and similar new questions in the wrong-answer loop use the new-question
 * allowance.
 * Assignment helpers and exam prep run on arch's server in both prices.
 */
export const PLANS: readonly Plan[] = [
  {
    id: "free",
    name: "무료",
    where: "웹 · 휴대폰 · 아이패드 · PC",
    month: 0,
    semester: 0,
    byoMonth: 0,
    byoSemester: 0,
    forWho: "일정·시간표 정리가 먼저고, AI는 가끔 써 보고 싶은 학생",
    features: [
      "시간표·일정·마감·복습 카드·알림 무제한",
      "월 자료 2개 올리기·요약",
      "만든 문제 다시 풀기·오답 반복 무제한 (서술형 답 AI 채점은 월 10문항)",
      "받아쓴 강의 글(txt) 올려 정리 월 2개",
    ],
    archAi: ["arch의 AI: 질문 월 15회, 새 문제 월 10개"],
    ownAi: ["PC 앱에서 내 AI 연결 가능 (자료 한도는 같아요)"],
  },
  {
    id: "plus",
    name: "플러스",
    where: "웹 · 휴대폰 · 아이패드 · PC",
    month: 9_900,
    semester: 36_900,
    byoMonth: 6_900,
    byoSemester: 25_900,
    forWho: "강의자료로 요약하고 문제 풀며 복습하는 학생. 대부분 학생에게 맞아요",
    includes: "무료의 모든 기능에 더해",
    features: [
      "월 자료 50개 올리기·요약, 올린 자료는 2GB까지 계속 보관",
      "만든 문제 다시 풀기·오답 반복 무제한 (서술형 답 AI 채점은 월 80문항, 비슷한 새 문제는 새 문제 한도에서 빠져요)",
      "녹음 파일 받아쓰기 월 3시간, 받아쓴 글 정리 월 12개",
    ],
    archAi: [
      "arch의 AI로 요약 월 50개, 새 문제 월 300개, 질문 월 250회 (하루 40회)",
      "과제·발표 도우미 월 5회 (과제 조건표, 보고서 구조, 발표 대본)",
      "시험 범위 총정리 월 6회 (과목마다 한 번씩)",
    ],
    ownAi: [
      "PC 앱에서는 내 AI로 요약·질문·문제 (arch 한도에서 빠지지 않아요)",
      "휴대폰·아이패드·웹의 arch AI는 절반: 요약 25개, 새 문제 150개, 질문 월 125회 (하루 20회), 서술형 답 AI 채점 40문항",
      "과제·발표 도우미 월 3회, 시험 범위 총정리 월 3회",
    ],
  },
  {
    id: "max",
    name: "맥스",
    where: "웹 · 휴대폰 · 아이패드 · PC",
    month: 19_900,
    /** Monthly only at launch: the 4-month pass waits for real exam-season usage (GPT review 12/13). */
    semester: 0,
    byoMonth: 13_900,
    byoSemester: 0,
    forWho:
      "자료를 많이 올리고 문제를 수백 개씩 푸는 학생, 매 수업을 녹음하거나 시험 기간에 몰아서 공부하는 학생",
    includes: "플러스의 모든 기능에 더해",
    features: [
      "월 자료 100개 올리기·요약, 올린 자료는 2GB까지 계속 보관",
      "서술형 답 AI 채점 월 200문항",
      "녹음 파일 받아쓰기 월 7시간, 받아쓴 글 정리 월 30개",
    ],
    archAi: [
      "arch의 AI로 요약 월 100개, 새 문제 월 800개, 질문 월 400회 (하루 70회)",
      "과제·발표 도우미 월 10회 (독후감·초안 검토까지)",
      "시험 범위 총정리 월 10회",
    ],
    ownAi: [
      "PC 앱에서는 내 AI로 요약·질문·문제 (arch 한도에서 빠지지 않아요)",
      "휴대폰·아이패드·웹의 arch AI는 절반: 요약 50개, 새 문제 400개, 질문 월 200회 (하루 35회), 서술형 답 AI 채점 100문항",
      "과제·발표 도우미 월 5회, 시험 범위 총정리 월 5회",
    ],
  },
] as const;

/** Rows for the side-by-side comparison. Order matches PLANS. */
export const COMPARE_ROWS = [
  { label: "일정·시간표·복습 카드", values: ["O", "O", "O"] },
  { label: "월 자료 올리기·요약", values: ["2개", "50개", "100개"] },
  { label: "만든 문제 다시 풀기·오답 반복", values: ["무제한", "무제한", "무제한"] },
  {
    label: "서술형 답 AI 채점 (구독 있으면)",
    values: ["월 10문항", "월 80문항 (40문항)", "월 200문항 (100문항)"],
  },
  { label: "녹음 파일 받아쓰기", values: ["—", "월 3시간", "월 7시간"] },
  { label: "받아쓴 강의 글 정리", values: ["월 2개", "월 12개", "월 30개"] },
  { label: "과제·발표 도우미 (구독 있으면)", values: ["—", "월 5회 (3회)", "월 10회 (5회)"] },
  { label: "시험 범위 총정리 (구독 있으면)", values: ["—", "월 6회 (3회)", "월 10회 (5회)"] },
  { label: "arch의 AI로 요약 (구독 있으면)", values: ["2개", "월 50개 (25개)", "월 100개 (50개)"] },
  {
    label: "arch의 AI로 질문 (구독 있으면)",
    values: ["월 15회", "월 250회 (125회)", "월 400회 (200회)"],
  },
  {
    label: "arch의 AI로 새 문제 (구독 있으면)",
    values: ["월 10개", "월 300개 (150개)", "월 800개 (400개)"],
  },
  { label: "PC 앱에서 내 AI로 만들기", values: ["O", "한도 없음", "한도 없음"] },
  { label: "AI 구독 있으면", values: ["—", "월 3,000원 할인", "월 6,000원 할인"] },
] as const;

/**
 * Recording top-ups and the exam pass are held back from the first paid launch:
 * long recordings re-send the whole file per window and the pass margin is thin
 * (docs/research/2026-12-13-pricing). Add entries here to show them again.
 */
export const ADD_ONS: readonly { name: string; price: string; body: string }[] = [];

export function formatWon(value: number): string {
  return `${value.toLocaleString("ko-KR")}원`;
}

/** Monthly and semester price for the chosen AI source. */
export function planPrice(plan: Plan, ownAi: boolean): { month: number; semester: number } {
  return ownAi
    ? { month: plan.byoMonth, semester: plan.byoSemester }
    : { month: plan.month, semester: plan.semester };
}

/** Won saved per month when the student's own AI is connected. */
export function ownAiDiscount(plan: Plan): number {
  return plan.month - plan.byoMonth;
}

/** True when the plan sells a 4-month pass. */
export function hasSemester(plan: Plan): boolean {
  return plan.semester > 0;
}

/** Won saved by paying once per semester instead of monthly. */
export function semesterSaving(plan: Plan, ownAi = false): number {
  const price = planPrice(plan, ownAi);
  if (price.month === 0 || price.semester === 0) return 0;
  return price.month * SEMESTER_MONTHS - price.semester;
}
