"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { type ActiveJobRow, useActiveJobs } from "@/lib/hooks/use-active-jobs";

/**
 * 진행 중인 비동기 AI 작업 (요약·문제·위저드 등)을 어디서든 보여주는 도크.
 *
 * 데스크톱: 우하단 floating 카드 (sidebar와 안 겹치게 right).
 * 모바일: 하단 tab bar 위에 띄움.
 *
 * 항상 1번 fetch로 active 전체 가져옴. 작업 0개면 마운트 자체 안 함.
 */
export function JobsDock() {
  const { jobs } = useActiveJobs();
  const [expanded, setExpanded] = useState(false);
  const dockRef = useRef<HTMLDivElement>(null);
  const visible = jobs.length > 0;

  // Sticky action bars (quiz, calendar import) sit above the tab bar at the same height as this
  // dock. Publish the dock height so they can lift above it instead of hiding under it.
  useEffect(() => {
    const root = document.documentElement;
    const node = dockRef.current;
    if (!visible || !node) {
      root.style.removeProperty("--jobs-dock-h");
      return;
    }
    const publish = () => root.style.setProperty("--jobs-dock-h", `${node.offsetHeight + 8}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(node);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--jobs-dock-h");
    };
  }, [visible]);

  if (!visible) return null;

  return (
    // 모바일 탭바(h-14=56px) + iOS safe area(최대 ~34px) + 여백 8px ≈ 98px.
    // 종전 bottom-[72px]는 탭바 위에 살짝 떴지만 iPhone 14 Pro Max safe-area에서 가림.
    // bottom-[calc(...)] 임의값 클래스로 모바일은 safe-area 반영, sm+에서는 bottom-6로 덮어쓰기.
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(80px+env(safe-area-inset-bottom))] z-40 flex justify-center px-4 sm:right-6 sm:bottom-6 sm:left-auto sm:justify-end sm:px-0">
      <div
        ref={dockRef}
        className="pointer-events-auto w-full max-w-[360px] overflow-hidden rounded-[14px] border border-[var(--color-apple-hairline)] bg-white shadow-[0_8px_24px_rgba(0,0,0,0.08),0_2px_6px_rgba(0,0,0,0.04)]"
      >
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls="active-job-list"
          onClick={() => setExpanded((v) => !v)}
          className="flex w-full items-center gap-2 border-b border-[var(--color-apple-hairline-soft)] px-4 py-2.5 text-left"
        >
          <Pulse />
          <span
            className="text-[12px] wght-560 text-[var(--color-apple-ink)]"
            style={{ letterSpacing: "-0.012em" }}
          >
            진행 중 {jobs.length}건
          </span>
          <span
            className="ml-auto text-[10.5px] wght-450 text-[var(--color-apple-muted)]"
            style={{ letterSpacing: "-0.012em" }}
          >
            {expanded ? "접기" : "자세히 보기"}
          </span>
        </button>
        <ul
          id="active-job-list"
          hidden={!expanded}
          className="max-h-[min(50dvh,320px,max(48px,calc(100dvh_-_260px)))] overflow-y-auto"
        >
          {jobs.slice(0, 3).map((j) => (
            <li key={j.id}>
              <JobRow job={j} />
            </li>
          ))}
          {jobs.length > 3 && (
            <li className="px-4 py-2 text-[11px] wght-450 text-[var(--color-apple-muted)]">
              + {jobs.length - 3}건 더
            </li>
          )}
        </ul>
      </div>
    </div>
  );
}

function JobRow({ job }: { job: ActiveJobRow }) {
  const href = jobHref(job);
  const subtitle = checkpointLabel(job.checkpointStage) ?? job.materialTitle ?? null;
  const progress = Math.max(0, Math.min(100, job.checkpointProgress ?? 0));
  const inner = (
    <div className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-[var(--color-apple-pearl)]">
      <Spinner />
      <div className="min-w-0 flex-1">
        <p
          className="truncate text-[12.5px] wght-560 text-[var(--color-apple-ink)]"
          style={{ letterSpacing: "-0.012em" }}
        >
          {job.toolLabel}
        </p>
        {subtitle && (
          <p
            className="truncate text-[11px] wght-450 text-[var(--color-apple-muted)]"
            style={{ letterSpacing: "-0.012em" }}
          >
            {subtitle}
          </p>
        )}
        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-[var(--color-apple-hairline-soft)]">
          <div
            className="h-full rounded-full bg-[var(--color-apple-action)] transition-[width] duration-500"
            style={{ width: `${Math.max(progress, job.status === "running" ? 15 : 4)}%` }}
          />
        </div>
      </div>
      <span className="shrink-0 text-[10.5px] wght-560 text-[var(--color-apple-muted)]">
        {job.status === "pending" ? "대기" : "진행"}
      </span>
    </div>
  );
  return href ? <Link href={href}>{inner}</Link> : inner;
}

function checkpointLabel(stage?: string): string | null {
  if (!stage) return null;
  return (
    {
      queued: "작업 순서를 기다리는 중",
      "retry-queued": "자동 복구를 준비하는 중",
      processing: "입력을 준비하는 중",
      "rebuilding-input": "저장된 입력을 복구하는 중",
      "generating-summary": "요약을 만드는 중",
      "extracting-exam": "기출 원문을 가져오는 중",
      "generating-quiz": "문제를 만드는 중",
      "verifying-output": "결과를 확인하고 저장하는 중",
    }[stage] ?? null
  );
}

function jobHref(job: ActiveJobRow): string | null {
  // 자료 작업이면 해당 자료 페이지로 — 결과 돌아오면 거기서 보임
  if (job.materialId && job.courseId) {
    return `/dashboard/study/${encodeURIComponent(job.courseId)}/${job.materialId}`;
  }
  return null;
}

function Pulse() {
  return (
    <span aria-hidden className="relative inline-flex h-2 w-2">
      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--color-apple-action)] opacity-60" />
      <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--color-apple-action)]" />
    </span>
  );
}

function Spinner() {
  return (
    <span
      aria-hidden
      className="inline-block h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-[1.5px] border-[var(--color-apple-hairline)] border-t-[var(--color-apple-action)]"
    />
  );
}
