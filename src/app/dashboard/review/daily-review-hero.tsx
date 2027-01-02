import Link from "next/link";
import type { CSSProperties } from "react";
import { CourseStack } from "@/components/course-stack";
import ui from "@/components/group.module.css";
import { archButton, archTone } from "@/lib/course-arch";
import type { DailyReview } from "@/lib/daily-review";
import styles from "./review.module.css";
import type { ReviewCourse } from "./review-courses";
import { ReviewPile } from "./review-pile";

const dateFormat = new Intl.DateTimeFormat("ko-KR", {
  month: "long",
  day: "numeric",
  weekday: "short",
  timeZone: "Asia/Seoul",
});
/** What today's review holds: the mix, in the order it is asked. */
export function dailyMix(
  daily: Pick<DailyReview, "blocks" | "waitingTwins">,
): Array<{ label: string; count: number }> {
  const count = (kind: string) =>
    daily.blocks
      .filter((block) => block.kind === kind)
      .reduce((sum, block) => sum + block.questionIds.length, 0);
  return [
    { label: "틀렸던 문제", count: count("retry") },
    { label: "비슷한 새 문제", count: count("twin") + daily.waitingTwins },
    { label: "잊기 전에 다시", count: count("memory") },
  ].filter((part) => part.count > 0);
}

/** The one entry to "오늘 복습" at the top of the review page. */
export function DailyReviewHero({
  course,
  pile,
  daily,
  wrongCount,
  nextWrong,
  upcomingHref,
  allCoursesNote,
}: {
  /** The course with the most to review lends its colour. */
  course: { name: string; color?: string | null } | null;
  /** Courses with questions today, the most first. */
  pile: ReviewCourse[];
  daily: DailyReview & { held: number };
  wrongCount: number;
  nextWrong: { title: string; quizId: string } | null;
  upcomingHref: string | null;
  /** Inside a term folder: today's review still holds every course. */
  allCoursesNote: boolean;
}) {
  const due = daily.total > 0;
  const tone = course ? archTone(course.name, course.color) : "blue";
  const action = due
    ? { href: "/dashboard/review/today", label: "오늘 복습 시작" }
    : nextWrong
      ? { href: `/dashboard/quiz/${nextWrong.quizId}/wrong`, label: "오답 다시 풀기" }
      : upcomingHref
        ? { href: upcomingHref, label: "예정 목록 보기" }
        : null;
  return (
    <section aria-labelledby="daily-review-title" className={styles.hero}>
      {due && pile.length > 0 ? (
        <ReviewPile courses={pile} />
      ) : (
        // With the pile cleared, one finished stack stands here.
        <CourseStack tone={tone} stage={due || nextWrong ? "due" : 4} className={styles.arch} />
      )}
      <div className={styles.say}>
        <h2 id="daily-review-title">
          {due ? (
            <>
              오늘 복습 <b>{daily.total}</b>문제
            </>
          ) : nextWrong ? (
            nextWrong.title
          ) : (
            "오늘 복습 끝"
          )}
        </h2>
        <p>
          {due ? (
            <>
              {dailyMix(daily).map((part) => (
                <span key={part.label}>
                  {part.label} <b>{part.count}</b>
                </span>
              ))}
              {allCoursesNote && <span>모든 과목이 함께 나와요</span>}
            </>
          ) : nextWrong ? (
            `다시 풀 오답 ${wrongCount}문제`
          ) : daily.nextDueAt ? (
            <>
              다음 복습{" "}
              <time dateTime={daily.nextDueAt}>{dateFormat.format(new Date(daily.nextDueAt))}</time>
            </>
          ) : (
            "새로 틀린 문제가 생기면 여기에 모여요"
          )}
        </p>
        {daily.held > 0 && <p>밀린 복습 {daily.held}문제는 내일부터 나눠서 나와요</p>}
        {action && (
          <Link
            href={action.href}
            className={`${ui.stone} ${styles.go}`}
            style={archButton(tone) as CSSProperties}
          >
            {action.label}
          </Link>
        )}
      </div>
    </section>
  );
}
