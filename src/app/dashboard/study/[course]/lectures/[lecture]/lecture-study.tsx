"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { AiSourceToggle } from "@/components/ai-source-toggle";
import { ClayStage } from "@/components/clay-stage/clay-stage";
import { towerView } from "@/components/clay-stage/scene";
import { stackBlocks } from "@/components/clay-stage/stack";
import ui from "@/components/group.module.css";
import plain from "@/components/plain.module.css";
import { SoftLoader } from "@/components/soft-loader";
import { clientErrorMessage } from "@/lib/client-error";
import { type ArchStage, archButton, archTone } from "@/lib/course-arch";
import { useJob } from "@/lib/hooks/use-job";
import { cancelOwnAiTask, dismissOwnAiTask, startOwnAiTask } from "@/lib/own-ai/tasks";
import { useOwnAi, useOwnAiTasks } from "@/lib/own-ai/use-own-ai";

export interface LectureQuiz {
  id: string;
  questionCount: number;
  attemptCount: number;
  wrongCount: number;
}

const QUESTIONS = 8;

/** Four blocks: recorded, organised, questions solved, nothing left to review. */
export function lectureStage(organised: boolean, quizzes: LectureQuiz[]): ArchStage {
  if (!organised) return 1;
  const solved = quizzes.filter((quiz) => quiz.attemptCount > 0);
  if (!solved.length) return 2;
  return solved.some((quiz) => quiz.wrongCount > 0) ? 3 : 4;
}

/** How far this class has come, in the same blocks as its course. */
function LectureTower({
  lectureId,
  course,
  quizzes,
}: {
  lectureId: string;
  course: { name: string; color: string | null };
  quizzes: LectureQuiz[];
}) {
  const stage = lectureStage(true, quizzes);
  const questions = quizzes.reduce((sum, quiz) => sum + quiz.questionCount, 0);
  const wrong = quizzes.reduce((sum, quiz) => sum + quiz.wrongCount, 0);
  const steps = [
    { label: "받아쓰기", sub: "" },
    { label: "정리", sub: "" },
    { label: "문제", sub: questions ? `${questions}개` : "" },
    { label: "복습", sub: wrong ? `${wrong}개 남음` : "" },
  ];
  const blocks = stackBlocks(lectureId, archTone(course.name, course.color), stage).map(
    (block, index) => ({ ...block, h: 0.72, on: index === stage }),
  );
  return (
    <div className="-mx-5 h-[230px] sm:mx-0 sm:h-[250px] sm:w-[290px] sm:shrink-0">
      <ClayStage
        className="h-full"
        scene={{ towers: [{ id: lectureId, blocks }], view: towerView(blocks, { sx: 0.32 }) }}
        label="이 수업의 공부 단계"
        labels={steps.map(({ label, sub }, index) => ({
          id: blocks[index].id,
          at: "side",
          on: index === stage,
          content: (
            <span className="whitespace-nowrap text-[17px]">
              {label} {sub ? <small>{sub}</small> : null}
              <span className="sr-only">
                {index < stage ? ", 끝남" : index === stage ? ", 지금 할 단계" : ""}
              </span>
            </span>
          ),
        }))}
      />
    </div>
  );
}

/** What to do with this class next: one button that follows how far the student has come. */
export function LectureStudy({
  lectureId,
  course,
  materialId,
  ensureMaterial,
  quizzes,
  activeJobId,
  onAsk,
}: {
  lectureId: string;
  course: { id: string; name: string; color: string | null };
  materialId: string | null;
  /** The transcript as study material; made on first use for older lectures. */
  ensureMaterial: () => Promise<string>;
  quizzes: LectureQuiz[];
  activeJobId: string | null;
  onAsk: () => Promise<void>;
}) {
  const router = useRouter();
  const [jobId, setJobId] = useState(activeJobId);
  const [starting, setStarting] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { job, error: jobError } = useJob(jobId);
  const ownAi = useOwnAi();
  const ownTask = useOwnAiTasks().find(
    (task) => task.kind === "quiz" && task.materialId === materialId && task.status === "active",
  );

  // Open the questions only when the student asked for them on this visit.
  const started = useRef(false);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const quizId = (job?.result as { quizId?: string } | null)?.quizId;
  const jobStatus = job?.status;
  useEffect(() => {
    if (jobStatus !== "done") return;
    if (quizId && started.current) router.push(`/dashboard/quiz/${quizId}`);
    else {
      setJobId(null);
      router.refresh();
    }
  }, [jobStatus, quizId, router]);

  const failed = jobStatus === "error" || jobStatus === "cancelled";
  const making = starting || Boolean(ownTask) || (Boolean(jobId) && !failed && !jobError);

  async function make() {
    if (making) return;
    setStarting(true);
    setError(null);
    started.current = true;
    try {
      const material = await ensureMaterial();
      const request = {
        count: QUESTIONS,
        difficulty: "보통",
        kinds: ["multiple-choice", "short-answer"],
        intentNote: "교수님이 시험에 나온다고 했거나 여러 번 강조한 내용을 먼저 문제로 내 주세요.",
      };
      if (ownAi.active) {
        const task = await startOwnAiTask({
          kind: "quiz",
          materialId: material,
          title: `${QUESTIONS}문제`,
          courseId: course.id,
          body: { materialId: material, request },
        });
        if (task.status === "error") throw new Error(task.error ?? "문제를 만들지 못했어요.");
        // Someone who moved on opens it from the finished-work list instead.
        if (here.current && task.result && "quizId" in task.result) {
          dismissOwnAiTask(task.id);
          router.push(`/dashboard/quiz/${task.result.quizId}`);
        }
        return;
      }
      const response = await fetch(`/api/materials/${material}/quiz`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(request),
      });
      const body = await response.json();
      if (!body.ok) throw new Error(body.error);
      setJobId(body.jobId);
    } catch (e) {
      setError(clientErrorMessage(e, "문제를 만들지 못했어요. 다시 눌러 주세요."));
    } finally {
      setStarting(false);
    }
  }

  async function ask() {
    setAsking(true);
    setError(null);
    try {
      await onAsk();
    } catch (e) {
      setError(clientErrorMessage(e, "질문 창을 열지 못했어요. 다시 눌러 주세요."));
    } finally {
      setAsking(false);
    }
  }

  const fresh = quizzes.find((quiz) => quiz.attemptCount === 0);
  const wrong = quizzes.find((quiz) => quiz.attemptCount > 0 && quiz.wrongCount > 0);
  const next = fresh
    ? {
        title: `문제 ${fresh.questionCount}개가 준비됐어요`,
        label: "문제 풀기",
        href: `/dashboard/quiz/${fresh.id}`,
      }
    : wrong
      ? {
          title: `틀린 문제가 ${wrong.wrongCount}개 남았어요`,
          label: "틀린 문제 다시 풀기",
          href: `/dashboard/quiz/${wrong.id}/wrong`,
        }
      : quizzes.length
        ? { title: "이 수업 문제를 모두 맞혔어요", label: "새 문제 풀기", href: null }
        : { title: "들은 걸 문제로 확인해 보세요", label: "이 수업으로 문제 풀기", href: null };
  const tone = archButton(archTone(course.name, course.color)) as CSSProperties;
  const problem =
    error ?? jobError ?? (failed ? (job?.errorMessage ?? "문제를 만들지 못했어요.") : null);

  return (
    <section
      aria-label="이 수업 공부하기"
      className="flex flex-col sm:flex-row sm:items-center sm:gap-6"
    >
      <LectureTower lectureId={lectureId} course={course} quizzes={quizzes} />
      <div className="w-full min-w-0 sm:flex-1">
        <h2 className="break-keep text-[24px] leading-[30px] wght-700 tracking-[-0.045em] text-fg">
          {making ? "문제를 만들고 있어요" : next.title}
        </h2>
        <p className="mt-1.5 break-keep text-[16px] leading-[24px] tracking-[-0.02em] text-sub">
          {making
            ? "보통 1분쯤 걸려요. 다른 화면을 봐도 계속 만들어요."
            : next.href
              ? "틀린 문제는 복습에 저절로 들어가요."
              : "교수님이 강조한 내용부터 문제로 내요."}
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1">
          {making ? (
            <span role="status" className={`${plain.button} w-full sm:w-auto`}>
              <SoftLoader size={18} /> 만드는 중
            </span>
          ) : next.href ? (
            <Link href={next.href} style={tone} className={`${ui.stone} w-full sm:w-auto`}>
              {next.label}
            </Link>
          ) : (
            <button
              type="button"
              onClick={make}
              disabled={ownAi.checking}
              style={tone}
              className={`${ui.stone} w-full sm:w-auto`}
            >
              {next.label}
            </button>
          )}
          {ownTask ? (
            <button
              type="button"
              onClick={() => cancelOwnAiTask(ownTask.id)}
              className={plain.plainButton}
            >
              취소
            </button>
          ) : null}
          <button type="button" onClick={ask} disabled={asking} className={plain.plainButton}>
            {asking ? "여는 중" : "수업에 질문하기"}
          </button>
          {next.href && !making ? (
            <button type="button" onClick={make} className={plain.plainButton}>
              새 문제 만들기
            </button>
          ) : null}
        </div>
        <AiSourceToggle disabled={making} className="mt-3" />
        {problem ? (
          <p role="alert" className={plain.alert}>
            {problem}
          </p>
        ) : null}
      </div>
    </section>
  );
}
