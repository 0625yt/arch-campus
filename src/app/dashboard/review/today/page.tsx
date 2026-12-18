import { RotateCcw } from "lucide-react";
import { redirect } from "next/navigation";
import { AppleShell } from "@/components/apple-shell";
import { tryGetOwnerId } from "@/lib/auth";
import { getQuizForSolving } from "@/lib/data/quizzes";
import { getExamFocus, type LoopItem, listLoopItems } from "@/lib/data/wrong-loop";
import { kstDateKey } from "@/lib/kst";
import { buildTodaySession, type LoopBlock, shuffledOrder } from "@/lib/wrong-loop";
import { blockKey, TodaySessionView, todayPath } from "./today-view";

export const dynamic = "force-dynamic";

const primaryAction =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-accent px-4 text-sm wght-620 text-on-accent hover:opacity-90";

/**
 * Today's wrong-answer loop in one place: yesterday's misses again (options shuffled), then
 * the similar new questions for the ones answered right a few days ago. One block per quiz,
 * because grading runs per quiz; finishing a block comes back here for the next one.
 */
export default async function ReviewTodayPage({
  searchParams,
}: {
  searchParams: Promise<{ block?: string }>;
}) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");

  let items: LoopItem[];
  try {
    items = await listLoopItems(ownerId, { strict: true });
  } catch (error) {
    console.error("[review/today] load failed", error);
    return (
      <AppleShell pb="tall">
        <section role="alert" className="mt-6 glass-card rounded-[18px] p-5 sm:p-6">
          <h1 className="text-lg wght-620 text-fg">오늘 풀 문제를 불러오지 못했어요</h1>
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

  const now = new Date();
  const session = buildTodaySession(items, await getExamFocus(ownerId, now), now.getTime());
  const requested = (await searchParams).block;
  const ordered = [
    ...session.blocks.filter((block) => blockKey(block) === requested),
    ...session.blocks.filter((block) => blockKey(block) !== requested),
  ];

  // The first block whose quiz still loads; a deleted quiz drops its rows by cascade.
  let current: {
    block: LoopBlock;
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
  const others = current ? ordered.filter((block) => block !== current.block) : [];

  return (
    <TodaySessionView
      session={session}
      current={current && quiz ? { block: current.block, quiz } : null}
      others={others}
    />
  );
}
