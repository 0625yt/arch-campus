/**
 * Plan names, prices and limits shown on /plans and the landing page.
 * Payment is not open yet (beta is free). Prices are the planned ones from
 * the 2026-12-13 pricing review; change them here only.
 * Limits here are display copy. Enforcement will live server-side when billing opens.
 */

export type PlanId = "free" | "byo" | "plus";
export type Billing = "month" | "semester";

export interface Plan {
  id: PlanId;
  name: string;
  /** Where the plan works, in one short line. */
  where: string;
  /** Monthly price in KRW. 0 for free. */
  month: number;
  /** Price for one semester (4 months) in KRW. */
  semester: number;
  summary: string;
  features: readonly string[];
}

export const SEMESTER_MONTHS = 4;

/** True until billing opens. Every paid CTA then says the beta is free. */
export const BETA_FREE = true;

export const PLANS: readonly Plan[] = [
  {
    id: "free",
    name: "무료",
    where: "웹 · 휴대폰 · PC",
    month: 0,
    semester: 0,
    summary: "일정 관리는 계속 무료, AI는 맛보기로",
    features: [
      "시간표·일정·복습 카드·알림 무제한",
      "AI 맛보기: 자료 월 2개, 질문 월 15번, 문제 만들기 월 1번",
      "녹음은 브라우저 받아쓰기로",
    ],
  },
  {
    id: "byo",
    name: "내 AI 연결",
    where: "PC 설치형 앱 · 휴대폰에서는 결과 보기",
    month: 4_900,
    semester: 17_900,
    summary: "이미 쓰는 ChatGPT·Claude·Gemini로 더 싸게",
    features: [
      "요약·질문·문제 만들기를 내 AI로",
      "자료 월 50개까지 정리·보관",
      "녹음 정확하게 받아쓰기 월 5시간",
    ],
  },
  {
    id: "plus",
    name: "플러스",
    where: "웹 · 휴대폰 · PC 어디서나",
    month: 9_900,
    semester: 36_900,
    summary: "AI 구독 없이, arch의 AI로 전부",
    features: [
      "요약·질문·문제·과제 도우미를 arch의 AI로",
      "자료 월 50개, 질문 하루 30번",
      "녹음 정확하게 받아쓰기 월 10시간",
      "한도를 넘어도 멈추지 않고 가벼운 AI로 이어서",
    ],
  },
] as const;

export const ADD_ONS = [
  { name: "녹음 추가", price: "월 +5,000원", body: "정확하게 받아쓰기를 월 40시간까지" },
  { name: "시험 패스", price: "3주 6,900원", body: "시험 기간에만 플러스처럼. 자동 결제 없음" },
] as const;

export function formatWon(value: number): string {
  return `${value.toLocaleString("ko-KR")}원`;
}

/** Percent saved by paying per semester instead of monthly, rounded down. */
export function semesterSaving(plan: Plan): number {
  if (plan.month === 0) return 0;
  return Math.floor((1 - plan.semester / (plan.month * SEMESTER_MONTHS)) * 100);
}
