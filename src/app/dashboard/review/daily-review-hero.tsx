import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { DailyReview } from "@/lib/daily-review";

const dateFormat = new Intl.DateTimeFormat("ko-KR", {
  month: "long",
  day: "numeric",
  weekday: "short",
  timeZone: "Asia/Seoul",
});
const primaryAction =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-accent px-4 text-sm wght-620 text-on-accent hover:opacity-90";
const textAction =
  "inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm wght-560 text-fg-muted hover:bg-surface-strong hover:text-fg";

/** ["어제 틀린 문제 2", "비슷한 새 문제 1", "잊기 전에 다시 5"]: what today's review holds. */
export function dailyMix(daily: Pick<DailyReview, "blocks" | "waitingTwins">): string[] {
  const count = (kind: string) =>
    daily.blocks
      .filter((block) => block.kind === kind)
      .reduce((sum, block) => sum + block.questionIds.length, 0);
  const twins = count("twin") + daily.waitingTwins;
  return [
    count("retry") > 0 && `어제 틀린 문제 ${count("retry")}`,
    twins > 0 && `비슷한 새 문제 ${twins}`,
    count("memory") > 0 && `잊기 전에 다시 ${count("memory")}`,
  ].filter((part): part is string => !!part);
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
  return (
    <section
      aria-labelledby="daily-review-title"
      className="glass-card home-glass mt-5 rounded-[28px] px-5 pb-5 pt-5 sm:px-7 sm:pb-6 sm:pt-6"
    >
      <h2 id="daily-review-title" className="text-[14px] wght-600 text-accent">
        {daily.total > 0 ? "오늘 복습" : nextWrong ? "다시 풀 오답" : "다음 복습"}
      </h2>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          {daily.total > 0 ? (
            <>
              <p className="flex items-baseline gap-1.5 text-fg">
                <span className="text-[48px] leading-none wght-600 tabular-nums tracking-[-0.03em]">
                  {daily.total}
                </span>
                <span className="text-[16px] wght-500 text-fg-muted">문제</span>
              </p>
              <ul className="mt-3 flex flex-wrap gap-1.5">
                {dailyMix(daily).map((part) => (
                  <li
                    key={part}
                    className="whitespace-nowrap rounded-full bg-surface-strong px-3 py-1 text-[13px] wght-560 tabular-nums text-fg"
                  >
                    {part}
                  </li>
                ))}
              </ul>
              <p className="mt-2.5 text-[13px] text-fg-muted">
                틀린 문제와 잊을 때가 된 문제를 한 번에 풀어요
                {allCoursesNote ? ". 모든 과목이 함께 나와요" : ""}
              </p>
            </>
          ) : (
            <>
              <h3 className="break-words text-[18px] leading-snug wght-600 text-fg">
                {nextWrong ? nextWrong.title : "오늘 복습은 다 했어요"}
              </h3>
              <p className="mt-1 text-[14px] text-fg-muted">
                {nextWrong
                  ? `남은 오답 ${wrongCount}문제`
                  : daily.nextDueAt && (
                      <>
                        다음 복습{" "}
                        <time dateTime={daily.nextDueAt}>
                          {dateFormat.format(new Date(daily.nextDueAt))}
                        </time>
                      </>
                    )}
              </p>
            </>
          )}
        </div>
        {daily.total > 0 ? (
          <Link href="/dashboard/review/today" className={primaryAction}>
            오늘 복습 시작 <ArrowRight aria-hidden size={15} />
          </Link>
        ) : nextWrong ? (
          <Link href={`/dashboard/quiz/${nextWrong.quizId}/wrong`} className={primaryAction}>
            오답 다시 풀기 <ArrowRight aria-hidden size={15} />
          </Link>
        ) : upcomingHref ? (
          <Link href={upcomingHref} className={textAction}>
            예정 목록 보기 <ArrowRight aria-hidden size={15} />
          </Link>
        ) : null}
      </div>
    </section>
  );
}
