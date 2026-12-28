"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CourseTile } from "@/components/group";
import { SoftLoader } from "@/components/soft-loader";
import type { QuizListItem } from "@/lib/data/quizzes";
import { useJob } from "@/lib/hooks/use-job";
import { QuizContextWrapper } from "./quiz-context-wrapper";

/**
 * 내 문제 grid — client 컴포넌트.
 *
 * server page에서 quizzes를 fetch해서 props로 전달.
 * 우클릭/long-press/⋯ 시 메뉴 (QuizContextWrapper) — 추가 요청·삭제.
 *
 * 상태 두 가지를 이 목록이 들고 있다:
 *   - hiddenIds: 삭제 optimistic 숨김 (server refresh 도착 전까지 안 보임)
 *   - pendingJobs: "추가 요청"으로 생성 중인 job들 → 상단에 "생성 중…" placeholder 카드.
 *     모달은 요청 즉시 닫히고(사용자는 자유 이동), 생성은 여기서 백그라운드로 감시한다.
 *     완료되면 placeholder 제거 + router.refresh()로 진짜 카드가 fetch돼 자리를 잇는다.
 */

interface PendingJob {
  jobId: string;
  /** placeholder 카드에 보일 라벨 — 원본 퀴즈/강의명 */
  label: string;
  courseName: string | null;
  courseColor: string | null;
}

export function QuizzesGrid({ quizzes }: { quizzes: QuizListItem[] }) {
  const router = useRouter();
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(new Set());
  const [pendingJobs, setPendingJobs] = useState<PendingJob[]>([]);
  const visible = quizzes.filter((q) => !hiddenIds.has(q.id));

  function hide(id: string) {
    setHiddenIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }
  function unhide(id: string) {
    setHiddenIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }

  const addPending = useCallback((job: PendingJob) => {
    setPendingJobs((prev) => (prev.some((p) => p.jobId === job.jobId) ? prev : [job, ...prev]));
  }, []);

  const resolvePending = useCallback(
    (jobId: string, navigateTo?: string) => {
      setPendingJobs((prev) => prev.filter((p) => p.jobId !== jobId));
      // 새 퀴즈가 생겼으니 목록을 다시 fetch — placeholder 자리를 진짜 카드가 잇는다.
      router.refresh();
      if (navigateTo) router.push(navigateTo);
    },
    [router],
  );

  return (
    <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {pendingJobs.map((p) => (
        <PendingQuizCard key={p.jobId} pending={p} onResolve={resolvePending} />
      ))}
      {visible.map((q) => (
        <QuizContextWrapper
          key={q.id}
          quizId={q.id}
          quizTitle={q.title}
          materialId={q.materialId}
          courseName={q.courseName}
          courseColor={q.courseColor}
          onHide={hide}
          onUnhide={unhide}
          onPending={addPending}
        >
          {({ openMenu }) => <QuizCard quiz={q} onOpenMenu={openMenu} />}
        </QuizContextWrapper>
      ))}
    </ul>
  );
}

/**
 * 생성 중 placeholder — "추가 요청"으로 만드는 퀴즈가 준비될 때까지 자리를 지킨다.
 * job 상태를 직접 감시: done이면 그 자리에서 새 퀴즈로 이동, error면 사라지고 알림.
 * 클릭은 막아둔다(아직 아무 데도 못 감).
 */
function PendingQuizCard({
  pending,
  onResolve,
}: {
  pending: PendingJob;
  onResolve: (jobId: string, navigateTo?: string) => void;
}) {
  const { job } = useJob(pending.jobId);

  useEffect(() => {
    if (job?.status === "done") {
      const newQuizId = (job.result as { quizId?: string } | null)?.quizId;
      onResolve(pending.jobId, newQuizId ? `/dashboard/quiz/${newQuizId}` : undefined);
    } else if (job?.status === "error" || job?.status === "cancelled") {
      onResolve(pending.jobId);
    }
  }, [job?.status, job?.result, pending.jobId, onResolve]);

  return (
    <li
      aria-busy="true"
      className="flex items-start gap-3 rounded-[24px] bg-group px-4 py-4 text-fg"
    >
      <CourseTile name={pending.courseName ?? pending.label} color={pending.courseColor} />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-[16px] leading-[22px] tracking-[-0.02em] wght-620">
          <SoftLoader size={14} className="shrink-0 text-accent" />새 문제를 만들고 있어요
        </p>
        <p className="mt-1 break-keep text-[14px] leading-[20px] text-sub">
          다른 화면으로 가도 돼요. 다 되면 여기 떠요.
        </p>
      </div>
    </li>
  );
}

function QuizCard({
  quiz,
  onOpenMenu,
}: {
  quiz: QuizListItem;
  onOpenMenu: (pos: { x: number; y: number }) => void;
}) {
  // 이미 풀었고 마지막 시도에서 못 맞힌 문제가 있으면 → 카드 클릭은 "오답만 다시 풀기".
  // 그래야 틀린 것만 빠르게 복습. 전부 맞혔거나 안 풀었으면 처음부터.
  // wrongCount는 wrong_items_v 뷰 기준 실제 남은 오답 수 — 빼셈(안 푼 문제까지 셈)을 쓰지 않는다.
  const wrongCount = quiz.wrongCount;
  const hasWrong = quiz.attemptCount > 0 && wrongCount > 0;
  const href = hasWrong ? `/dashboard/quiz/${quiz.id}/wrong` : `/dashboard/quiz/${quiz.id}`;

  return (
    <li className="relative rounded-[24px] bg-group text-fg">
      <Link
        href={href}
        className={`flex items-start gap-3 rounded-[24px] pl-4 pr-13 pt-4 ${hasWrong ? "pb-3" : "pb-4"}`}
      >
        <CourseTile name={quiz.courseName ?? quiz.title} color={quiz.courseColor} />
        <span className="min-w-0 flex-1 break-keep [overflow-wrap:anywhere]">
          <span className="block text-[16px] leading-[22px] tracking-[-0.02em] wght-620">
            {quiz.title}
          </span>
          <span className="mt-1 block text-[14px] leading-[20px] tracking-[-0.01em] text-sub">
            {quiz.courseName ?? "과목 미지정"}, {quiz.questionCount}문제,{" "}
            {quiz.mode === "extracted"
              ? "기출 원문"
              : quiz.mode === "twin"
                ? "틀린 문제로 만든 새 문제"
                : quiz.difficulty}
          </span>
          <span className="block text-[14px] leading-[20px] tracking-[-0.01em] text-sub">
            {quiz.attemptCount === 0 ? (
              <span className="wght-560 text-accent">아직 안 풀었어요</span>
            ) : quiz.lastScore !== null && quiz.lastAttemptTotal !== null ? (
              `${quiz.attemptCount}번 풀이, 최근 ${quiz.lastScore}/${quiz.lastAttemptTotal}`
            ) : (
              `${quiz.attemptCount}번 풀이`
            )}
            , <span suppressHydrationWarning>{formatRelative(quiz.createdAt)}</span> 만듦
          </span>
        </span>
      </Link>

      {hasWrong && (
        <div className="flex flex-wrap items-center gap-2 pb-4 pl-16 pr-4">
          <Link
            href={`/dashboard/quiz/${quiz.id}/wrong`}
            className="inline-flex min-h-11 items-center rounded-[16px] bg-action px-4 text-[15px] wght-600 text-on-action"
          >
            오답 {wrongCount}문제 복습
          </Link>
          <Link
            href={`/dashboard/quiz/${quiz.id}`}
            className="inline-flex min-h-11 items-center rounded-[16px] bg-tile px-4 text-[15px] wght-560 text-fg"
          >
            전체 다시
          </Link>
        </div>
      )}

      <button
        type="button"
        aria-label="문제 메뉴"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          onOpenMenu({ x: r.right, y: r.bottom });
        }}
        className="absolute right-1.5 top-2 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full text-[var(--color-apple-muted)] transition-colors hover:bg-tile hover:text-[var(--color-apple-ink)]"
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
          <title>문제 메뉴</title>
          <circle cx="3" cy="8" r="1.4" />
          <circle cx="8" cy="8" r="1.4" />
          <circle cx="13" cy="8" r="1.4" />
        </svg>
      </button>
    </li>
  );
}

function formatRelative(iso: string): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "최근";
  const diff = Date.now() - then;
  const min = Math.round(diff / 60000);
  if (min < 1) return "방금 전";
  if (min < 60) return `${min}분 전`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}시간 전`;
  const day = Math.round(hr / 24);
  if (day < 30) return `${day}일 전`;
  const mon = Math.round(day / 30);
  return `${mon}개월 전`;
}
