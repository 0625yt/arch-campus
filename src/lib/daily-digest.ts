export interface DigestInput {
  dueReviews: number;
  deadlineDays: number[];
  firstClassMinute: number | null;
}

export const DIGEST_DEADLINE_DAYS = 2;

export function formatClock(minuteOfDay: number): string {
  const hour = Math.floor(minuteOfDay / 60);
  const minute = minuteOfDay % 60;
  const period = hour < 12 ? "오전" : "오후";
  const clock = `${period} ${hour % 12 || 12}시`;
  return minute === 0 ? clock : `${clock} ${minute}분`;
}

export function buildDigestBody(input: DigestInput): string | null {
  const { dueReviews, deadlineDays, firstClassMinute } = input;
  let deadlineCount = 0;
  let earliestDeadline = DIGEST_DEADLINE_DAYS;
  for (const day of deadlineDays) {
    if (day >= 0 && day <= DIGEST_DEADLINE_DAYS) {
      deadlineCount += 1;
      earliestDeadline = Math.min(earliestDeadline, day);
    }
  }
  if (dueReviews <= 0 && deadlineCount === 0) return null;

  const pieces: string[] = [];
  if (dueReviews > 0) {
    pieces.push(`복습 ${dueReviews > 999 ? "999+" : dueReviews}문제`);
  }
  if (deadlineCount > 0) {
    const label = earliestDeadline === 0 ? "오늘" : `D-${earliestDeadline}`;
    pieces.push(
      deadlineCount === 1 ? `마감 1개 ${label}` : `마감 ${deadlineCount}개, 가장 빠른 건 ${label}`,
    );
  }
  if (firstClassMinute !== null) {
    pieces.push(`첫 수업 ${formatClock(firstClassMinute)}`);
  }
  return `오늘 ${pieces.join(", ")}`;
}

/** Seconds one review card takes, the same estimate the home study rows use. */
const SECONDS_PER_REVIEW = 90;

/** Evening review nudge: only when some of today's review is still left. Counts only. */
export function buildReviewNudgeBody(leftReviews: number): string | null {
  if (leftReviews <= 0) return null;
  const count = leftReviews > 999 ? "999+" : String(leftReviews);
  const minutes = Math.max(1, Math.ceil((Math.min(leftReviews, 999) * SECONDS_PER_REVIEW) / 60));
  return `오늘 복습 ${count}문제가 남았어요. 약 ${minutes}분이면 끝나요`;
}
