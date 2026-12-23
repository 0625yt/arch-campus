import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { AppleShell } from "@/components/apple-shell";
import { BackLink } from "@/components/page-header";
import type { DailyReview, DailyReviewBlock } from "@/lib/daily-review";
import { dailyBlockKey } from "@/lib/daily-review";
import type { QuizSolveView } from "@/lib/data/quizzes";
import { QuizSolver } from "../../quiz/[quizId]/quiz-solver";
import { MakeTwinsButton } from "./make-twins-button";

export const todayPath = "/dashboard/review/today";
export const blockKey = dailyBlockKey;

const blockLabel: Record<DailyReviewBlock["kind"], string> = {
  retry: "어제 틀린 문제",
  twin: "비슷한 새 문제",
  memory: "잊기 전에 다시",
};

const dateFormat = new Intl.DateTimeFormat("ko-KR", {
  month: "long",
  day: "numeric",
  weekday: "short",
  timeZone: "Asia/Seoul",
});
const primaryAction =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-accent px-4 text-sm wght-620 text-on-accent hover:opacity-90";
const _textAction =
  "inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm wght-560 text-fg-muted hover:bg-surface-strong hover:text-fg";

/** Today's review session without data loading, so a preview can render it with fixtures. */
export function TodaySessionView({
  session,
  current,
  others,
}: {
  session: Pick<DailyReview, "total" | "waitingTwins" | "nextDueAt">;
  current: { block: DailyReviewBlock; quiz: QuizSolveView } | null;
  others: DailyReviewBlock[];
}) {
  const quiz = current?.quiz;
  return (
    <AppleShell pb="tall">
      <header className="mb-5 fade-up">
        <BackLink href="/dashboard/review" label="복습" />
        <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h1 className="text-[24px] wght-620 text-fg sm:text-[28px]">오늘 복습</h1>
          {session.total > 0 && (
            <p className="text-[14px] wght-560 tabular-nums text-accent">{session.total}문제</p>
          )}
        </div>
        <p className="mt-1 text-[13px] leading-relaxed text-fg-muted">
          어제 틀린 문제, 비슷한 새 문제, 잊을 때가 된 문제를 한 번에 풀어요. 틀린 문제는 같은
          문제와 비슷한 새 문제를 모두 맞히면 졸업이에요.
        </p>
      </header>

      {session.waitingTwins > 0 && (
        <section
          aria-labelledby="twins-title"
          className="glass-card home-glass mb-5 rounded-[22px] px-5 py-4 sm:px-6"
        >
          <h2 id="twins-title" className="text-[16px] wght-620 text-fg">
            비슷한 새 문제를 풀 차례예요
          </h2>
          <p className="mt-1 mb-3 text-[13px] text-fg-muted">
            며칠 전 다시 맞힌 {session.waitingTwins}문제를 숫자·조건만 바꿔 새로 내요. 정답만 외운
            건지 확인하는 단계예요.
          </p>
          <MakeTwinsButton count={session.waitingTwins} refreshAfter={!current} />
        </section>
      )}

      {current && quiz ? (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2 text-[12px] wght-560">
            <span className="rounded-full bg-surface-strong px-2.5 py-1 text-fg">
              {blockLabel[current.block.kind]}
            </span>
            {current.block.inExam && (
              <span className="rounded-full bg-[var(--color-urgent-soft)] px-2.5 py-1 text-[var(--color-urgent-strong)]">
                시험 범위
              </span>
            )}
          </div>
          <QuizSolver
            key={blockKey(current.block)}
            quiz={quiz}
            scope={current.block.kind === "memory" ? "review" : "loop"}
            continueHref={todayPath}
          />
          {others.length > 0 && (
            <section aria-labelledby="next-blocks" className="mt-8">
              <h2 id="next-blocks" className="px-1 text-[16px] wght-600 text-fg">
                다음 묶음
              </h2>
              <ul className="glass-card home-glass mt-2 divide-y divide-line overflow-hidden rounded-[18px]">
                {others.map((block) => (
                  <li key={blockKey(block)}>
                    <Link
                      href={`${todayPath}?block=${encodeURIComponent(blockKey(block))}`}
                      className="flex min-h-14 items-center justify-between gap-3 px-4 py-2.5 hover:bg-surface-strong"
                    >
                      <span className="min-w-0 break-words text-[14px] wght-560 text-fg">
                        <span className="mr-1.5 text-[12px] wght-560 text-fg-muted">
                          {blockLabel[block.kind]}
                          <span className="sr-only"> · </span>
                        </span>
                        {block.title}
                      </span>
                      <span className="flex shrink-0 items-center gap-1 text-[13px] text-fg-muted">
                        {block.questionIds.length}문제 <ArrowRight aria-hidden size={14} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      ) : (
        session.waitingTwins === 0 && (
          <section className="glass-card home-glass rounded-[24px] px-5 py-9 text-center sm:px-7">
            <p className="text-[12px] wght-560 text-[var(--color-apple-success)]">오늘 몫 끝</p>
            <h2 className="mt-3 text-xl wght-620 text-fg">오늘 복습을 다 했어요</h2>
            <p className="mt-2 text-sm text-fg-muted">
              {session.nextDueAt
                ? `다음 문제는 ${dateFormat.format(new Date(session.nextDueAt))}에 나와요.`
                : "문제를 풀면 틀린 문제와 다시 볼 문제가 다음 날부터 여기에 모여요."}
            </p>
            <Link className={`${primaryAction} mt-5`} href="/dashboard/review">
              복습 목록 보기 <ArrowRight aria-hidden size={15} />
            </Link>
          </section>
        )
      )}
    </AppleShell>
  );
}
