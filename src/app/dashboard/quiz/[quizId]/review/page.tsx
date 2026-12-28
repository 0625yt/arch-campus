import { notFound, redirect } from "next/navigation";
import { AppleEmptyState } from "@/components/apple-empty";
import { AppleShell } from "@/components/apple-shell";
import { BackLink } from "@/components/page-header";
import { tryGetOwnerId } from "@/lib/auth";
import { isLectureMaterial } from "@/lib/data/lecture-recordings";
import { getQuizForSolving } from "@/lib/data/quizzes";
import { listDueQuestionIds } from "@/lib/data/reviews";
import { LectureSource } from "../lecture-source";
import { QuizSolver } from "../quiz-solver";

export const dynamic = "force-dynamic";

export default async function QuizReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ quizId: string }>;
  searchParams: Promise<{ limit?: string }>;
}) {
  const { quizId } = await params;
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");

  const requestedLimit = Number((await searchParams).limit);
  const limit = [5, 10, 20].includes(requestedLimit) ? requestedLimit : 200;
  const dueIds = (await listDueQuestionIds({ ownerId, quizId })).slice(0, limit);
  if (dueIds.length === 0) {
    const quiz = await getQuizForSolving({ ownerId, quizId });
    if (!quiz) notFound();
    return (
      <AppleShell pb="tall">
        <div className="mt-12">
          <AppleEmptyState
            eyebrow="복습 완료"
            eyebrowColor="var(--color-apple-success)"
            title="이 묶음은 오늘 다 봤어요"
            sub="답을 떠올린 난이도에 맞춰 다음 복습일에 다시 보여드릴게요."
            ctaPrimary={{ href: "/dashboard/review", label: "복습 목록으로", tone: "primary" }}
          />
        </div>
      </AppleShell>
    );
  }
  const quiz = await getQuizForSolving({ ownerId, quizId, onlyQuestionIds: dueIds });
  if (!quiz || quiz.questions.length === 0) notFound();

  return (
    <AppleShell pb="tall">
      <header className="mb-6 flex items-center justify-between gap-3 fade-up">
        <BackLink href="/dashboard/review" label="복습" />
        <h1 className="text-[17px] wght-620 text-fg">오늘 복습 {quiz.questions.length}문제</h1>
      </header>
      <LectureSource lecture={await isLectureMaterial(ownerId, quiz.materialId)}>
        <QuizSolver quiz={quiz} scope="review" />
      </LectureSource>
    </AppleShell>
  );
}
