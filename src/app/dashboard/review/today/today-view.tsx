import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { AppleShell } from "@/components/apple-shell";
import type { QuizSolveView } from "@/lib/data/quizzes";
import type { LoopBlock, TodaySession } from "@/lib/wrong-loop";
import { QuizSolver } from "../../quiz/[quizId]/quiz-solver";
import { MakeTwinsButton } from "./make-twins-button";

export const todayPath = "/dashboard/review/today";
export const blockKey = (block: LoopBlock) => `${block.kind}:${block.quizId}`;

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

/** Today's loop session without data loading, so a preview can render it with fixtures. */
export function TodaySessionView({
  session,
  current,
  others,
}: {
  session: Pick<TodaySession, "total" | "waitingTwins" | "nextDueAt">;
  current: { block: LoopBlock; quiz: QuizSolveView } | null;
  others: LoopBlock[];
}) {
  const quiz = current?.quiz;
  return (
    <AppleShell pb="tall">
      <header className="mb-5 fade-up">
        <Link href="/dashboard/review" className={`${textAction} -ml-2`}>
          ← 복습
        </Link>
        <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h1 className="text-[24px] wght-620 text-fg sm:text-[28px]">오늘 다시 풀 문제</h1>
          {session.total > 0 && (
            <p className="text-[14px] wght-560 tabular-nums text-accent">{session.total}문제</p>
          )}
        </div>
        <p className="mt-1 text-[13px] leading-relaxed text-fg-muted">
          틀린 문제는 다음 날 같은 문제로, 맞히면 며칠 뒤 비슷한 새 문제로 다시 나와요. 둘 다 맞히면
          졸업이에요.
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
              {current.block.kind === "twin" ? "비슷한 새 문제" : "같은 문제 다시"}
            </span>
            {current.block.inExam && (
              <span className="rounded-full bg-[var(--color-urgent-soft)] px-2.5 py-1 text-[var(--color-urgent-strong)]">
                시험 범위
              </span>
            )}
          </div>
          <QuizSolver quiz={quiz} scope="loop" continueHref={todayPath} />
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
                        {block.kind === "twin" ? `비슷한 새 문제 · ${block.title}` : block.title}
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
            <h2 className="mt-3 text-xl wght-620 text-fg">오늘 다시 풀 문제를 다 풀었어요</h2>
            <p className="mt-2 text-sm text-fg-muted">
              {session.nextDueAt
                ? `다음 문제는 ${dateFormat.format(new Date(session.nextDueAt))}에 나와요.`
                : "틀린 문제가 생기면 다음 날 여기에 모여요."}
            </p>
            <Link className={`${primaryAction} mt-5`} href="/dashboard/review">
              오답 노트 보기 <ArrowRight aria-hidden size={15} />
            </Link>
          </section>
        )
      )}
    </AppleShell>
  );
}
