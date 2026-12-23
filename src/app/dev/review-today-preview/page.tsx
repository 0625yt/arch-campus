import { notFound } from "next/navigation";
import { TodaySessionView } from "@/app/dashboard/review/today/today-view";
import type { QuizSolveView } from "@/lib/data/quizzes";
import { shuffledOrder } from "@/lib/wrong-loop";

export const dynamic = "force-dynamic";

const QUIZ_ID = "00000000-0000-4000-8000-0000000000e1";

/** Fictional wrong-answer loop data for local UI checks; never served in production. */
export default async function ReviewTodayPreviewPage({
  searchParams,
}: {
  searchParams: Promise<{ empty?: string; kind?: string }>;
}) {
  if (process.env.NODE_ENV === "production") notFound();
  const params = await searchParams;
  const memory = params.kind === "memory";
  if (params.empty === "1")
    return (
      <TodaySessionView
        session={{ total: 0, waitingTwins: 0, nextDueAt: "2026-12-22T15:00:00.000Z" }}
        current={null}
        others={[]}
      />
    );

  const choices = [
    { key: "A" as const, text: "나머지가 모두 다르다" },
    { key: "B" as const, text: "나머지가 같은 두 수가 반드시 있다" },
    { key: "C" as const, text: "나머지가 0인 수가 반드시 있다" },
    { key: "D" as const, text: "모든 수가 짝수다" },
  ];
  const quiz: QuizSolveView = {
    id: QUIZ_ID,
    materialId: null,
    courseId: null,
    courseName: null,
    title: "이산수학 6장 확인 문제",
    difficulty: "보통",
    watermark: "이 자료는 학습 보조용이며, 직접 풀고 원문과 해설을 확인하세요.",
    total: 1,
    generationQuality: null,
    examReport: null,
    questions: [
      {
        id: 1,
        kind: "multiple-choice",
        difficulty: "보통",
        topic: "비둘기집 원리",
        stem: "정수 8개를 7로 나눈 나머지로 분류할 때 반드시 성립하는 것은?",
        choices: shuffledOrder(choices, "preview"),
      },
    ],
  } as QuizSolveView;

  return (
    <TodaySessionView
      session={{ total: 9, waitingTwins: 1, nextDueAt: null }}
      current={{
        block: {
          kind: memory ? "memory" : "retry",
          quizId: QUIZ_ID,
          title: quiz.title,
          questionIds: [1],
          inExam: true,
        },
        quiz,
      }}
      others={[
        {
          kind: "twin",
          quizId: "00000000-0000-4000-8000-0000000000e2",
          title: "이산수학 5장 확인 문제",
          questionIds: [2],
          inExam: false,
        },
        {
          kind: memory ? "retry" : "memory",
          quizId: "00000000-0000-4000-8000-0000000000e3",
          title: "운영체제 3장 프로세스 스케줄링",
          questionIds: [1, 2, 3, 4, 5],
          inExam: false,
        },
      ]}
    />
  );
}
