import { RotateCcw } from "lucide-react";
import { redirect } from "next/navigation";
import { AppleShell } from "@/components/apple-shell";
import { tryGetOwnerId } from "@/lib/auth";
import type { DailyReview, DailyReviewBlock } from "@/lib/daily-review";
import { loadDailyReview } from "@/lib/data/daily-review";
import { isLectureMaterial } from "@/lib/data/lecture-recordings";
import { getQuizForSolving } from "@/lib/data/quizzes";
import { kstDateKey } from "@/lib/kst";
import { shuffledOrder } from "@/lib/wrong-loop";
import { blockKey, TodaySessionView, todayPath } from "./today-view";

export const dynamic = "force-dynamic";

const primaryAction =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-action px-4 text-sm wght-620 text-on-action hover:opacity-90";

/**
 * "오늘 복습" in one place: yesterday's misses again (options shuffled), the similar new
 * questions for the ones answered right a few days ago, then the spaced-repetition cards that
 * are due. One block per quiz, because grading runs per quiz; finishing a block comes back
 * here for the next one.
 */
export default async function ReviewTodayPage({
  searchParams,
}: {
  searchParams: Promise<{ block?: string }>;
}) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");

  const now = new Date();
  let session: DailyReview;
  try {
    session = await loadDailyReview(ownerId, { strict: true, now });
  } catch {
    console.error("[review/today] load failed");
    return (
      <AppleShell pb="tall">
        <section role="alert" className="mt-6 glass-card rounded-[18px] p-5 sm:p-6">
          <h1 className="text-lg wght-620 text-fg">오늘 복습을 불러오지 못했어요</h1>
          <p className="mt-1.5 text-sm text-fg-muted">
            풀 문제가 없는 게 아니라 잠깐 연결이 끊긴 거예요. 잠시 후 다시 불러와 주세요.
          </p>
          <a href={todayPath} className={`${primaryAction} mt-5`}>
            <RotateCcw aria-hidden size={15} /> 다시 불러오기
          </a>
        </section>
      </AppleShell>
    );
  }

  const requested = (await searchParams).block;
  const ordered = [
    ...session.blocks.filter((block) => blockKey(block) === requested),
    ...session.blocks.filter((block) => blockKey(block) !== requested),
  ];

  // The first block whose quiz still loads; a deleted quiz drops its rows by cascade.
  let current: {
    block: DailyReviewBlock;
    quiz: NonNullable<Awaited<ReturnType<typeof getQuizForSolving>>>;
  } | null = null;
  for (const block of ordered) {
    const quiz = await getQuizForSolving({
      ownerId,
      quizId: block.quizId,
      onlyQuestionIds: block.questionIds,
    });
    if (quiz?.questions.length) {
      current = { block, quiz };
      break;
    }
  }
  const dayKey = kstDateKey(now);
  const quiz =
    current?.block.kind === "retry"
      ? {
          ...current.quiz,
          questions: current.quiz.questions.map((question) =>
            question.kind === "multiple-choice"
              ? {
                  ...question,
                  choices: shuffledOrder(
                    question.choices,
                    `${dayKey}:${current?.block.quizId}:${question.id}`,
                  ),
                }
              : question,
          ),
        }
      : current?.quiz;
  const lecture = await isLectureMaterial(ownerId, current?.quiz.materialId ?? null);
  const others = current ? ordered.filter((block) => block !== current.block) : [];

  return (
    <TodaySessionView
      session={session}
      current={current && quiz ? { block: current.block, quiz, lecture } : null}
      others={others}
    />
  );
}
