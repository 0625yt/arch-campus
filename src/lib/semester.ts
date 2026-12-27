/**
 * 한국 학기 자동 추정 — 강의계획서에 학기가 명시 안 됐을 때 fallback.
 *
 * 봄학기(1학기): 3월 ~ 8월 (전반)
 * 가을학기(2학기): 9월 ~ 2월 (후반)
 *
 * 9~12월 = 그 해 가을학기, 1~2월 = 전년도 가을학기 (학사 일정상)
 * 3~8월 = 그 해 봄학기.
 */

import { kstParts } from "./kst";

export type SemesterTerm = "spring" | "fall";

export interface InferredSemester {
  year: number;
  term: SemesterTerm;
  label: string; // 예: "2026 봄학기"
  /** 학기 첫날 (ISO date, YYYY-MM-DD) — 한국 학사 일정 기준 추정 */
  termStart: string;
  /** 학기 마지막날 (ISO date) — 보통 15주차 종강 + 시험 1주 */
  termEnd: string;
}

export function inferSemester(now: Date = new Date()): InferredSemester {
  // KST calendar date: the server runs in UTC.
  const { year: y, month: m } = kstParts(now);

  if (m >= 3 && m <= 8) {
    // 3/1을 포함한 16개 수업 주. 요일별로 정확히 16회가 생성되도록 6/20에 닫는다.
    return {
      year: y,
      term: "spring",
      label: `${y} 봄학기`,
      termStart: `${y}-03-01`,
      termEnd: `${y}-06-20`,
    };
  }
  if (m >= 9) {
    return {
      year: y,
      term: "fall",
      label: `${y} 가을학기`,
      termStart: `${y}-09-01`,
      termEnd: `${y}-12-21`,
    };
  }
  // 1~2월 = 전년도 가을학기
  return {
    year: y - 1,
    term: "fall",
    label: `${y - 1} 가을학기`,
    termStart: `${y - 1}-09-01`,
    termEnd: `${y - 1}-12-21`,
  };
}
