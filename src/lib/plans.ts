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
      "월 자료 2개 올리기·요약",
      "받아쓴 강의 글(txt) 올려 정리 월 2개",
      "arch의 AI: 월 질문 15회, 월 문제 만들기 1회",
      "PC 앱에서 내 AI 연결 가능 (자료 한도는 같아요)",
    ],
  },
  {
    id: "byo",
    name: "스탠다드",
    where: "PC 앱에서 내 AI로 · 휴대폰에서는 보기와 복습",
    month: 4_900,
    semester: 17_900,
    summary: "이미 쓰는 AI가 있고 자료가 많은 학생",
    features: [
      "PC 앱에서 요약·질문·문제를 내 AI로 (횟수는 내 AI 요금제 한도)",
      "월 자료 50개 올리기·보관",
      "녹음 파일 받아쓰기 월 3시간, 받아쓴 글 정리 월 20개",
    ],
  },
  {
    id: "plus",
    name: "플러스",
    where: "웹 · 휴대폰 · PC 어디서나 arch의 AI로",
    month: 9_900,
    semester: 36_900,
    summary: "AI 구독 없이, 휴대폰에서도 전부",
    features: [
      "요약·질문·문제·과제 도우미를 arch의 AI로",
      "월 자료 50개 올리기, 그중 20개를 arch의 AI로 요약",
      "월 문제 만들기 20세트",
      "월 AI 질문 200회 (하루 20회까지)",
      "녹음 파일 받아쓰기 월 5시간, 받아쓴 글 정리 월 20개",
      "PC 앱에서 내 AI 연결도 가능",
    ],
  },
] as const;

/** Rows for the side-by-side comparison. Order matches PLANS. */
export const COMPARE_ROWS = [
  { label: "웹·휴대폰에서 쓰기", values: ["O", "O", "O"] },
  { label: "PC 앱에서 내 AI로 만들기", values: ["O", "O", "O"] },
  { label: "arch의 AI로 질문", values: ["월 15회", "—", "월 200회"] },
  { label: "월 자료 올리기", values: ["2개", "50개", "50개"] },
  { label: "arch의 AI로 자료 요약", values: ["2개", "—", "20개"] },
  { label: "받아쓴 강의 글 정리", values: ["월 2개", "월 20개", "월 20개"] },
  { label: "녹음 파일 받아쓰기", values: ["—", "월 3시간", "월 5시간"] },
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

/** Won saved by paying once per semester instead of monthly. */
export function semesterSaving(plan: Plan): number {
  if (plan.month === 0) return 0;
  return plan.month * SEMESTER_MONTHS - plan.semester;
}
