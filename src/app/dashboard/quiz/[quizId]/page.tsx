import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ExtractExamView } from "@/app/dashboard/study/[course]/[material]/extract-exam-view";
import { AppleShell } from "@/components/apple-shell";
import { OfflineQuizSaver } from "@/components/offline/offline-savers";
import { tryGetOwnerId } from "@/lib/auth";
import { isLectureMaterial } from "@/lib/data/lecture-recordings";
import { getExtractedExam, getQuizForSolving } from "@/lib/data/quizzes";
import { LectureSource } from "./lecture-source";
import { QuizSolver } from "./quiz-solver";

export default async function QuizSolvePage({ params }: { params: Promise<{ quizId: string }> }) {
  const { quizId } = await params;
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");

  const past = await getExtractedExam({ ownerId, quizId });
  if (past)
    return (
      <AppleShell pb="tall">
        <Link
          href={`/dashboard/study/${past.courseId ?? "personal"}/${past.materialId}`}
          className="mb-5 inline-block text-sm underline"
        >
          자료로 돌아가기
        </Link>
        <ExtractExamView key={past.quizId} extracted={past} />
      </AppleShell>
    );
  const quiz = await getQuizForSolving({ ownerId, quizId });
  if (!quiz) notFound();

  return (
    <div>
      {/* 1080px(default) — 본문 600px+ 확보. 좁으면 객관식 4지선다·서술형 답안이 잘림. */}
      <AppleShell pb="tall">
        {quiz.examReport && (
          <section
            aria-label="시험 대비 범위"
            className="mb-8 rounded-[20px] border-black/10 p-5 text-sm leading-relaxed bg-group"
          >
            <h2 className="mb-2 text-xl font-semibold">
              시험 대비 연습, {quiz.examReport.generatedPoints}/{quiz.examReport.totalPoints}점 범위
            </h2>
            <p>
              배점은 교수님 안내의 문항별 배점입니다. 연습 채점 결과는 교수님의 공식 점수와
              다릅니다.
            </p>
            {quiz.examReport.missing.length > 0 && (
              <>
                <p className="mt-3 font-medium">이번 연습에 포함하지 않은 문항</p>
                <ul className="list-[''] space-y-1.5">
                  {quiz.examReport.missing.map((i) => (
                    <li key={i.number}>
                      {i.number}번 {i.label} ({i.points}점), {i.reason ?? "자료 확인 필요"},{" "}
                      {i.sourceRequirement}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        )}
        <OfflineQuizSaver ownerId={ownerId} quizId={quiz.id} />
        <LectureSource lecture={await isLectureMaterial(ownerId, quiz.materialId)}>
          <QuizSolver
            quiz={quiz}
            practiceNotes={
              quiz.examReport ? (
                <details className="mb-5 rounded-[20px] border-black/10 p-4 text-sm leading-relaxed bg-group">
                  <summary className="cursor-pointer py-2 font-medium">
                    깊이 공부할 내용과 답안 점검 기준 보기
                  </summary>
                  <p>아래 기준은 AI 학습 안내이며 교수님의 공식 채점표가 아닙니다.</p>
                  {quiz.questions
                    .filter((q) => q.exam)
                    .map((q) => (
                      <div key={q.id} className="mt-4 border-t border-black/10 pt-4">
                        <h3 className="font-semibold">
                          {q.exam?.number}번 {q.exam?.label}
                        </h3>
                        <ul className="my-2 list-[''] space-y-1.5">
                          {q.exam?.focus.map((f) => (
                            <li key={f}>{f}</li>
                          ))}
                        </ul>
                        <p className="font-medium">답안 점검</p>
                        <ul className="my-2 list-[''] space-y-1.5">
                          {q.exam?.checks.map((f) => (
                            <li key={f}>{f}</li>
                          ))}
                        </ul>
                        {q.exam?.sources.map((s) => (
                          <p key={s.id} className="mt-2">
                            <Link
                              className="underline"
                              href={`/dashboard/study/${quiz.courseId}/${s.id}`}
                            >
                              {s.title}
                              {s.page ? `, ${s.page}쪽` : ""}
                            </Link>
                            <br />
                            <q>{s.quote}</q>
                          </p>
                        ))}
                      </div>
                    ))}
                </details>
              ) : undefined
            }
          />
        </LectureSource>
      </AppleShell>
    </div>
  );
}
