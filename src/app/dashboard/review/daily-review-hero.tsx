import { RotateCcw } from "lucide-react";
import Link from "next/link";
import { GlyphTile } from "@/components/group";
import ui from "@/components/group.module.css";
import type { DailyReview } from "@/lib/daily-review";
import { cn } from "@/lib/utils";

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
    { label: "어제 틀린 문제", count: count("retry") },
    { label: "비슷한 새 문제", count: count("twin") + daily.waitingTwins },
    { label: "잊기 전에 다시", count: count("memory") },
  ].filter((part) => part.count > 0);
}

/** The one entry to "오늘 복습" at the top of the review page. */
export function DailyReviewHero({
  daily,
  wrongCount,
  nextWrong,
  upcomingHref,
  allCoursesNote,
}: {
  daily: DailyReview;
  wrongCount: number;
  nextWrong: { title: string; quizId: string } | null;
  upcomingHref: string | null;
  /** Inside a term folder: today's review still holds every course. */
  allCoursesNote: boolean;
}) {
  const due = daily.total > 0;
  return (
    <section aria-labelledby="daily-review-title" className={cn(ui.panel, "mt-5")}>
      <div className={ui.panelHead}>
        <GlyphTile large>
          <RotateCcw size={21} strokeWidth={2.2} />
        </GlyphTile>
        <div className="min-w-0">
          <h2 id="daily-review-title" className={ui.panelTitle}>
            {due ? `오늘 복습 ${daily.total}문제` : nextWrong ? nextWrong.title : "오늘 복습 끝"}
          </h2>
          <p className={ui.panelSub}>
            {due ? (
              allCoursesNote ? (
                "모든 과목이 함께 나와요"
              ) : (
                "틀린 문제와 다시 볼 때가 된 문제"
              )
            ) : nextWrong ? (
              `다시 풀 오답 ${wrongCount}문제`
            ) : daily.nextDueAt ? (
              <>
                다음 복습{" "}
                <time dateTime={daily.nextDueAt}>
                  {dateFormat.format(new Date(daily.nextDueAt))}
                </time>
              </>
            ) : (
              "새로 틀린 문제가 생기면 여기에 모여요"
            )}
          </p>
        </div>
      </div>
      {due && (
        <ul className={ui.stats}>
          {dailyMix(daily).map((part) => (
            <li key={part.label} className={ui.stat}>
              <b>{part.count}</b>
              <span className={ui.rowSub}>{part.label}</span>
            </li>
          ))}
        </ul>
      )}
      {(due || nextWrong || upcomingHref) && (
        <div className={ui.actions}>
          {due ? (
            <Link href="/dashboard/review/today" className={ui.primary}>
              오늘 복습 시작
            </Link>
          ) : nextWrong ? (
            <Link href={`/dashboard/quiz/${nextWrong.quizId}/wrong`} className={ui.primary}>
              오답 다시 풀기
            </Link>
          ) : (
            upcomingHref && (
              <Link href={upcomingHref} className={ui.secondary}>
                예정 목록 보기
              </Link>
            )
          )}
        </div>
      )}
    </section>
  );
}
