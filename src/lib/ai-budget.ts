import { KST_OFFSET_MS, kstParts } from "@/lib/kst";

export interface AiUsageAggregateRow {
  tool: string;
  call_count: number;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_creation_tokens: number;
  cost_usd: number;
}

export interface AiUsageBreakdown {
  tool: string;
  label: string;
  calls: number;
  costUsd: number;
}

export interface MonthlyAiUsage {
  periodLabel: string;
  startsAt: string;
  resetsAt: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
  costUsd: number;
  budgetUsd: number | null;
  usagePercent: number | null;
  limitReached: boolean;
  breakdown: AiUsageBreakdown[];
}

const TOOL_LABELS: Record<string, string> = {
  "pdf-ocr": "자료 문자 인식",
  "classify-material": "자료 분류",
  summarize: "자료 요약",
  "summary-core": "핵심 요약",
  quiz: "문제 생성",
  chat: "자료 질문",
  "chat-free": "자유 질문",
  timetable: "시간표 인식",
  syllabus: "강의계획서",
  "exam-extract": "기출 분석",
  "exam-solve": "기출 풀이",
  presentation: "발표 구성",
  "report-structure": "리포트 구성",
  "report-checklist": "리포트 점검",
  "exam-cram": "벼락치기",
  "book-review": "독후감",
  "event-parse": "일정 정리",
  "assignment-chat": "과제 채팅",
  "assignment-brief": "과제 안내 분석",
  "assignment-review": "과제 초안 점검",
  "exam-plan": "시험 계획",
  "exam-instructions": "시험 안내 분석",
  "quiz-grade": "문제 채점",
  "quiz-verify": "문제 검수",
  "quiz-resolve": "문제 다시 풀기",
  "summary-verify": "요약 검수",
  "lecture-transcribe": "강의 받아쓰기",
  "lecture-notes": "강의 정리",
};

export function readMonthlyBudgetUsd(raw = process.env.AI_MONTHLY_BUDGET_USD): number | null {
  if (!raw?.trim()) return null;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 10_000) return null;
  return parsed;
}

/**
 * 작업별 요청 하나에 미리 잡아두는 예상 비용(USD). 실제 비용이 기록되면 오래된 예약부터 정산되고,
 * 남은 예약은 30분 뒤 만료된다. 측정 원가(docs/audit/2026-12-18-model-refresh.md, 질문 약 $0.0014,
 * 문제 10개 약 $0.02, 20쪽 자료 약 $0.04, 도우미 약 $0.06)의 2~5배로 잡았다.
 * 너무 작으면 동시 요청이 상한을 넘고, 너무 크면 남은 예약 때문에 상한 전에 막힌다.
 */
export const AI_RESERVE_USD = {
  /** AI를 부르지 않는 준비 단계(예: 질문 스레드 만들기). 상한만 확인한다. */
  none: 0.001,
  chat: 0.01,
  small: 0.01,
  grade: 0.03,
  quiz: 0.05,
  summary: 0.1,
  calendar: 0.1,
  wizard: 0.15,
  material: 0.2,
  exam: 0.25,
} as const;

/** 받아쓰기(분당 약 $0.0035) + 정리 몫. 받아쓴 글만 다시 정리하면 정리 몫만 잡는다. */
export function lectureReserveUsd(durationSeconds: number | null, transcribe: boolean): number {
  const notes = 0.03;
  if (!transcribe) return notes;
  const minutes = Math.ceil(Math.max(0, Number(durationSeconds) || 0) / 60);
  return Math.min(10, notes + Math.max(1, minutes) * 0.004);
}

/** 작업을 지정하지 않은 요청의 예약액. 실제 비용 기록 시 자동 정산된다. */
export function readAiRequestReserveUsd(raw = process.env.AI_REQUEST_RESERVE_USD): number {
  if (!raw?.trim()) return 0.1;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0.001 || parsed > 10) return 0.1;
  return parsed;
}

export function kstMonthWindow(now = new Date()): {
  label: string;
  startsAt: string;
  resetsAt: string;
} {
  const { year, month } = kstParts(now);
  const startsAt = new Date(Date.UTC(year, month - 1, 1) - KST_OFFSET_MS);
  const resetsAt = new Date(Date.UTC(year, month, 1) - KST_OFFSET_MS);
  return {
    label: `${year}년 ${month}월`,
    startsAt: startsAt.toISOString(),
    resetsAt: resetsAt.toISOString(),
  };
}

export function summarizeMonthlyAiUsage(
  rows: AiUsageAggregateRow[],
  options: { now?: Date; budgetUsd?: number | null } = {},
): MonthlyAiUsage {
  const window = kstMonthWindow(options.now);
  const budgetUsd = options.budgetUsd ?? null;
  const breakdown = rows
    .map((row) => ({
      tool: row.tool,
      label: TOOL_LABELS[row.tool] ?? row.tool,
      calls: Number(row.call_count) || 0,
      costUsd: Number(row.cost_usd) || 0,
    }))
    .sort((a, b) => b.costUsd - a.costUsd || b.calls - a.calls);
  const sum = (key: keyof AiUsageAggregateRow) =>
    rows.reduce((total, row) => total + (Number(row[key]) || 0), 0);
  const costUsd = sum("cost_usd");
  const usagePercent = budgetUsd ? Math.min(100, (costUsd / budgetUsd) * 100) : null;

  return {
    periodLabel: window.label,
    startsAt: window.startsAt,
    resetsAt: window.resetsAt,
    calls: sum("call_count"),
    inputTokens: sum("input_tokens"),
    outputTokens: sum("output_tokens"),
    cacheReadTokens: sum("cache_read_tokens"),
    cacheCreationTokens: sum("cache_creation_tokens"),
    costUsd,
    budgetUsd,
    usagePercent,
    limitReached: budgetUsd !== null && costUsd >= budgetUsd,
    breakdown,
  };
}

export function secondsUntilReset(resetsAt: string, now = new Date()): number {
  return Math.max(1, Math.ceil((new Date(resetsAt).getTime() - now.getTime()) / 1000));
}
