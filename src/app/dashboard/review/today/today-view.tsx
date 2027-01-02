import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { AppleShell } from "@/components/apple-shell";
import { CourseStack } from "@/components/course-stack";
import ui from "@/components/group.module.css";
import { BackLink } from "@/components/page-header";
import { archButton } from "@/lib/course-arch";
import type { DailyReview, DailyReviewBlock } from "@/lib/daily-review";
import { dailyBlockKey } from "@/lib/daily-review";
import type { QuizSolveView } from "@/lib/data/quizzes";
import { LectureSource } from "../../quiz/[quizId]/lecture-source";
import { QuizSolver } from "../../quiz/[quizId]/quiz-solver";
import { MakeTwinsButton } from "./make-twins-button";

export const todayPath = "/dashboard/review/today";
export const blockKey = dailyBlockKey;

const blockLabel: Record<DailyReviewBlock["kind"], string> = {
  retry: "틀렸던 문제",
  twin: "비슷한 새 문제",
  memory: "잊기 전에 다시",
};

const dateFormat = new Intl.DateTimeFormat("ko-KR", {
  month: "long",
  day: "numeric",
  weekday: "short",
  timeZone: "Asia/Seoul",
});
const BLUE = archButton("blue") as CSSProperties;

/** Today's review session without data loading, so a preview can render it with fixtures. */
export function TodaySessionView({
  session,
  current,
  others,
}: {
  session: Pick<DailyReview, "total" | "waitingTwins" | "nextDueAt">;
  current: { block: DailyReviewBlock; quiz: QuizSolveView; lecture?: boolean } | null;
  others: DailyReviewBlock[];
}) {
  const quiz = current?.quiz;
  return (
    <AppleShell pb="tall">
      <header className="mb-5 fade-up">
        <BackLink href="/dashboard/review" label="복습" />
        <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h1 className="text-[30px] wght-700 tracking-[-0.04em] text-fg">오늘 복습</h1>
          {session.total > 0 && (
            <p className="text-[17px] wght-560 tabular-nums text-sub">{session.total}문제</p>
          )}
        </div>
        {quiz && (
          <p className="mt-1 break-keep text-[15px] leading-relaxed text-sub">
            같은 문제와 비슷한 새 문제를 모두 맞히면 졸업이에요.
          </p>
        )}
      </header>

      {session.waitingTwins > 0 && (
        <section aria-labelledby="twins-title" className="mb-6 rounded-[24px] bg-group px-5 py-5">
          <h2 id="twins-title" className="text-[17px] wght-620 text-fg">
            비슷한 새 문제를 풀 차례예요
          </h2>
          <p className="mt-1 mb-4 break-keep text-[15px] leading-relaxed text-sub">
            며칠 전 다시 맞힌 {session.waitingTwins}문제를 숫자와 조건만 바꿔 새로 내요. 정답만 외운
            건지 확인하는 단계예요.
          </p>
          <MakeTwinsButton count={session.waitingTwins} refreshAfter={!current} />
        </section>
      )}

      {current && quiz ? (
        <>
          <p className="mb-2 flex flex-wrap gap-x-3 text-[15px] wght-620">
            <span className="text-fg">{blockLabel[current.block.kind]}</span>
            {current.block.inExam && (
              <span className="text-[var(--color-urgent-strong)]">시험 범위</span>
            )}
          </p>
          <LectureSource lecture={current.lecture ?? false}>
            <QuizSolver
              key={blockKey(current.block)}
              quiz={quiz}
              scope={current.block.kind === "memory" ? "review" : "loop"}
              continueHref={todayPath}
              continueLabel={others.length > 0 ? "오늘 남은 문제 이어서" : "오늘 복습 마치기"}
            />
          </LectureSource>
          {others.length > 0 && (
            <section aria-labelledby="next-blocks" className="mt-12">
              <h2 id="next-blocks" className="text-[20px] wght-700 tracking-[-0.03em] text-fg">
                다음 묶음
              </h2>
              <ul className="mt-2 divide-y divide-[var(--color-rule)]">
                {others.map((block) => (
                  <li key={blockKey(block)}>
                    <Link
                      href={`${todayPath}?block=${encodeURIComponent(blockKey(block))}`}
                      className="flex min-h-16 items-center justify-between gap-3 py-3"
                    >
                      <span className="min-w-0 break-words text-[16px] wght-560 text-fg">
                        <span className="block text-[14px] wght-400 text-sub">
                          {blockLabel[block.kind]}
                        </span>
                        {block.title}
                      </span>
                      <span className="flex shrink-0 items-center gap-1 text-[15px] text-sub">
                        {block.questionIds.length}문제 <ChevronRight aria-hidden size={16} />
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
          <section className="grid justify-items-center pt-6 text-center">
            <CourseStack tone="blue" stage={4} className="w-[min(300px,76vw)]" />
            <h2 className="text-[28px] wght-700 tracking-[-0.04em] text-fg">
              오늘 복습을 다 했어요
            </h2>
            <p className="mt-2 max-w-[30ch] break-keep text-[16px] leading-relaxed text-sub">
              {session.nextDueAt
                ? `다음 문제는 ${dateFormat.format(new Date(session.nextDueAt))}에 나와요.`
                : "문제를 풀면 틀린 문제와 다시 볼 문제가 다음 날부터 여기에 모여요."}
            </p>
            <Link className={`${ui.stone} mt-7`} style={BLUE} href="/dashboard/review">
              복습 목록 보기
            </Link>
          </section>
        )
      )}
    </AppleShell>
  );
}
