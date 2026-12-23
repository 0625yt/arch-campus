import type { EventView } from "@/lib/data/events";
import { addDaysToDateKey, dateKeyToDayNumber, kstDateKey, weekdayOfDateKey } from "@/lib/kst";

/**
 * 일정 표기 규칙 — 어디서든 같은 룰로 보여야 헷갈리지 않음.
 *
 * 시간표 수업 (kind=class): "[N주차] 글로컬 영어"
 *   - 학기 시작일 기준 같은 요일이 몇 번째인지로 주차 계산
 *   - termStart 없으면 "[수업]"으로 fallback
 *
 * 시험·과제·발표 (kind=exam/assignment/presentation):
 *   - "[시험] 글로컬 영어" (title이 과목명을 포함하면 그대로)
 *   - "[시험] 운영체제 · 중간고사" (title이 다른 일정 이름이면 과목명 + " · " + title)
 *
 * etc: "[기타] ..."
 */

const KIND_BRACKET: Record<EventView["kind"], string> = {
  class: "수업",
  exam: "시험",
  assignment: "과제",
  presentation: "발표",
  etc: "기타",
};

export function formatEventLabel(event: EventView): string {
  const bracket = formatBracket(event);
  const body = formatBody(event);
  return `[${bracket}] ${body}`;
}

/**
 * 캘린더 월 그리드 셀처럼 좁은 공간 전용 — 대괄호·prefix 다 떼고 본문만.
 * 색상이 kind를 구분하니까 텍스트는 과목명 중심으로 짧게.
 */
export function formatEventCompact(event: EventView): string {
  if (event.kind === "class") {
    const week = computeWeekNumber(event);
    const name = event.courseName ?? event.title;
    return week != null ? `${name} ${week}주` : name;
  }
  return formatBody(event);
}

/**
 * 큰 hero·헤딩에서 쓰는 라벨 — 대괄호 없이 자연스럽게.
 *   - class: "글로컬 영어 N주차"
 *   - exam/assignment/...: "운영체제 중간고사" 또는 title 그대로 (과목명 포함 시)
 */
export function formatEventHeading(event: EventView): string {
  if (event.kind === "class") {
    const week = computeWeekNumber(event);
    const name = event.courseName ?? event.title;
    return week != null ? `${name} ${week}주차` : name;
  }
  return formatBody(event);
}

function formatBracket(event: EventView): string {
  if (event.academicSource) return "학사 일정";
  if (event.kind === "class") {
    const week = computeWeekNumber(event);
    if (week != null) return `${week}주차`;
  }
  return KIND_BRACKET[event.kind];
}

function formatBody(event: EventView): string {
  // 시간표 수업: 본문 = 과목명만 (title도 보통 과목명이지만 중복 방지)
  if (event.kind === "class") {
    return event.courseName ?? event.title;
  }

  // 다른 일정: 과목명이 있고, title에 과목명이 안 들어있으면 prefix
  if (event.courseName) {
    const courseName = event.courseName;
    const title = event.title;
    if (title.includes(courseName) || courseName.includes(title)) {
      return title;
    }
    // title이 단순한 일정 이름 ("중간고사", "과제 1")이면 과목명 + 일정 이름
    return `${courseName} · ${title}`;
  }

  return event.title;
}

/**
 * 학기 시작일부터 같은 요일이 몇 번째인지 계산.
 * 예: termStart = 2026-03-02 (월), event = 2026-03-09 (월) → 2주차
 */
function computeWeekNumber(event: EventView): number | null {
  if (!event.courseTermStart) return null;
  const startKey = event.courseTermStart.slice(0, 10);
  const targetKey = kstDateKey(event.startsAt);
  const startDay = dateKeyToDayNumber(startKey);
  const targetDayNumber = dateKeyToDayNumber(targetKey);
  if (!Number.isFinite(startDay) || !Number.isFinite(targetDayNumber)) return null;
  if (targetDayNumber < startDay) return null;

  // 같은 요일끼리 비교 — 학기 첫 같은 요일을 찾고 그 이후 7일 단위로 카운트
  const targetWeekday = weekdayOfDateKey(targetKey);
  const offset = (targetWeekday - weekdayOfDateKey(startKey) + 7) % 7;
  const firstSameKey = addDaysToDateKey(startKey, offset);
  const firstSameDay = dateKeyToDayNumber(firstSameKey);
  if (firstSameDay > targetDayNumber) return null;
  const week = Math.floor((targetDayNumber - firstSameDay) / 7) + 1;
  if (week < 1 || week > 30) return null;
  return week;
}

export function isStudyEvent(event: EventView) {
  return (
    !event.academicSource &&
    (event.kind === "exam" || event.kind === "assignment" || event.kind === "presentation")
  );
}

export function studyTargetTime(event: EventView) {
  return event.kind === "assignment" ? (event.endsAt ?? event.startsAt) : event.startsAt;
}

export function assignmentProjectHref(id: string) {
  return `/dashboard/tools/assignment?project=${encodeURIComponent(id)}`;
}

export function studyAction(event: EventView) {
  if (event.assignmentProjectId)
    return { href: assignmentProjectHref(event.assignmentProjectId), label: "과제 이어서 하기" };
  if (!event.courseId || !isStudyEvent(event)) return null;
  const course = `/dashboard/study/${encodeURIComponent(event.courseId)}`;
  if (event.kind === "exam") return { href: `${course}/exam`, label: "시험 준비" };
  if (event.sourceMaterialId) {
    return {
      href: `${course}/${encodeURIComponent(event.sourceMaterialId)}`,
      label: event.kind === "assignment" ? "과제 안내" : "발표 자료",
    };
  }
  return { href: course, label: "과목 자료" };
}

export function calendarDayHref(when: string | Date): string {
  return `/dashboard/calendar?scale=day&date=${kstDateKey(when)}`;
}

/**
 * Narrow month cells must break a long word somewhere. Left alone the browser breaks at the
 * last syllable that fits ("데이터베이/스"); this offers a zero-width break opportunity in the
 * middle of every word of five or more characters, so it splits evenly ("데이터/베이스").
 * Where the word fits, the hidden break is never used.
 */
export function splitBalancedWords(text: string): string {
  return text
    .split(" ")
    .map((word) => {
      const chars = graphemes(word);
      if (chars.length < 5) return word;
      const mid = Math.ceil(chars.length / 2);
      return `${chars.slice(0, mid).join("")}\u200b${chars.slice(mid).join("")}`;
    })
    .join(" ");
}

const graphemeSegmenter =
  typeof Intl !== "undefined" && "Segmenter" in Intl
    ? new Intl.Segmenter("ko", { granularity: "grapheme" })
    : null;

/** User-visible characters, so a break never lands inside a joined emoji (👨‍👩‍👧‍👦). */
function graphemes(text: string): string[] {
  if (!graphemeSegmenter) return Array.from(text);
  return Array.from(graphemeSegmenter.segment(text), (part) => part.segment);
}
