import type { EventView } from "@/lib/data/events";
import { addDaysToDateKey, dateKeyToDayNumber, kstDateKey, weekdayOfDateKey } from "@/lib/kst";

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
 * The one name of an event, the same everywhere: no brackets, no separators.
 *   - class: "글로컬 영어 N주차"
 *   - exam/assignment/...: "운영체제 중간고사", or the title alone when it names the course
 */
export function formatEventHeading(event: EventView): string {
  if (event.kind === "class") {
    const week = computeWeekNumber(event);
    const name = event.courseName ?? event.title;
    return week != null ? `${name} ${week}주차` : name;
  }
  return formatBody(event);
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
    return `${courseName} ${title}`;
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

export function studyTargetTime(event: Pick<EventView, "kind" | "startsAt" | "endsAt">) {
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

/**
 * The words of a title that fit `lines` lines of about `perLine` characters. Month cells end on a
 * whole word instead of an ellipsis; the full title is one tap away.
 */
export function leadingWords(text: string, perLine: number, lines = 3): string {
  const kept: string[] = [];
  let line = 1;
  let used = 0;
  for (const word of text.split(" ")) {
    const length = graphemes(word).length;
    const joined = used ? used + 1 + length : length;
    if (joined <= perLine) used = joined;
    else {
      if (used) line += 1;
      line += Math.ceil(length / perLine) - 1;
      used = length % perLine || perLine;
    }
    if (line > lines && kept.length) break;
    kept.push(word);
  }
  return kept.join(" ");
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
