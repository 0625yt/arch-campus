"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { type RailStep, StepRail } from "@/components/step-rail";
import {
  cancelLectureUpload,
  dismissLectureUpload,
  getLectureUpload,
  getServerLectureUpload,
  type LectureUploadState,
  retryLectureUpload,
  subscribeLectureUpload,
} from "@/lib/lecture-upload";

export function useLectureUpload(): LectureUploadState | null {
  return useSyncExternalStore(subscribeLectureUpload, getLectureUpload, getServerLectureUpload);
}

export function lectureSteps(now: "upload" | "transcribe" | "organize", audio = true): RailStep[] {
  const labels = audio
    ? (["upload", "transcribe", "organize"] as const)
    : (["upload", "organize"] as const);
  const text = { upload: "올리기", transcribe: "받아쓰기", organize: "정리" };
  const at = (labels as readonly string[]).indexOf(now);
  return labels.map((key, i) => ({
    label: text[key],
    state: i < at ? "done" : i === at ? "now" : "todo",
  }));
}

const mb = (bytes: number) => (bytes / 1024 / 1024).toFixed(1);

function percentOf(upload: LectureUploadState): number {
  if (upload.uploaded || upload.phase === "done") return 100;
  return upload.total ? Math.min(100, Math.floor((upload.loaded / upload.total) * 100)) : 0;
}

function etaText(seconds: number): string {
  return seconds < 60
    ? `약 ${Math.max(5, seconds)}초 남음`
    : `약 ${Math.ceil(seconds / 60)}분 남음`;
}

function headlineOf(upload: LectureUploadState): string {
  switch (upload.phase) {
    case "failed":
      return upload.uploaded ? "정리를 시작하지 못했어요" : "녹음을 올리지 못했어요";
    case "done":
      return "녹음을 다 올렸어요";
    case "saving":
      return "올릴 준비를 하는 중이에요";
    case "starting":
      return "정리를 시작하는 중이에요";
    default:
      return percentOf(upload) >= 100 ? "거의 다 됐어요" : "녹음을 올리는 중이에요";
  }
}

function Bar({ percent, failed }: { percent: number; failed: boolean }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-surface-strong" aria-hidden>
      <div
        className={`h-full origin-left rounded-full transition-transform duration-300 ease-out ${failed ? "bg-urgent" : "bg-accent"}`}
        style={{ transform: `scaleX(${percent / 100})` }}
      />
    </div>
  );
}

/** Full card on the lectures page while a lecture goes up. */
export function LectureUploadCard({ upload }: { upload: LectureUploadState }) {
  const percent = percentOf(upload);
  const failed = upload.phase === "failed";
  return (
    <section className="glass-card home-glass p-5 text-fg sm:p-8" aria-label="녹음 올리기 진행">
      <StepRail
        steps={lectureSteps("upload", upload.uploadAudio)}
        label="녹음 정리 단계"
        className="mx-auto max-w-md"
      />
      <div className="mt-6 flex items-baseline gap-3">
        <h2 className="min-w-0 flex-1 text-base font-semibold text-fg">{headlineOf(upload)}</h2>
        {upload.uploadAudio && !failed ? (
          <span className="shrink-0 text-[34px] leading-none wght-600 tabular-nums tracking-[-0.03em]">
            {percent}%
          </span>
        ) : null}
      </div>
      <p className="mt-0.5 break-words text-sm text-fg-muted">{upload.title}</p>
      {upload.uploadAudio ? (
        <div className="mt-3">
          <Bar percent={percent} failed={failed} />
          <p className="mt-2 flex justify-between gap-3 text-xs tabular-nums text-fg-muted">
            <span>
              {mb(Math.min(upload.loaded, upload.total))} / {mb(upload.total)}MB
            </span>
            {upload.etaSeconds !== null && !failed ? (
              <span>{etaText(upload.etaSeconds)}</span>
            ) : null}
          </p>
        </div>
      ) : null}
      {failed ? (
        <p role="alert" className="mt-3 break-keep text-sm text-urgent">
          {upload.error}
        </p>
      ) : (
        <p className="mt-3 break-keep text-sm text-fg-muted">
          {upload.stalled
            ? "연결이 느려서 잠시 멈췄어요. 와이파이나 데이터를 확인해 주세요."
            : "앱 안에서 다른 화면을 봐도 계속 올라가요. 화면을 끄거나 앱을 닫으면 멈출 수 있어요."}
        </p>
      )}
      {upload.phase !== "starting" ? (
        <div className="mt-4 flex flex-wrap gap-2">
          {failed ? (
            <button
              type="button"
              onClick={retryLectureUpload}
              className="inline-flex min-h-11 items-center rounded-lg bg-accent px-4 text-sm font-semibold text-on-accent"
            >
              {upload.uploaded || !upload.uploadAudio ? "다시 시도" : "다시 올리기"}
            </button>
          ) : null}
          <button
            type="button"
            onClick={cancelLectureUpload}
            className="min-h-11 rounded-lg px-3 text-sm text-fg-muted hover:bg-surface"
          >
            {failed ? "그만두기" : "올리기 취소"}
          </button>
        </div>
      ) : null}
    </section>
  );
}

/** Thin strip under the top bar on every other dashboard page. */
export function LectureUploadStrip() {
  const upload = useLectureUpload();
  return (
    <>
      <p className="sr-only" role="status">
        {upload ? headlineOf(upload) : ""}
      </p>
      <StripBody upload={upload} />
    </>
  );
}

function StripBody({ upload }: { upload: LectureUploadState | null }) {
  const pathname = usePathname();
  if (!upload) return null;
  // The course's own lectures page shows the full card instead.
  if (pathname === `/dashboard/study/${upload.courseId}/lectures`) return null;
  // The finished lecture's own page already shows what happens next.
  if (upload.phase === "done" && upload.href?.split("?")[0] === pathname) return null;
  const percent = percentOf(upload);
  const failed = upload.phase === "failed";
  const done = upload.phase === "done";
  const href = upload.href ?? `/dashboard/study/${upload.courseId}/lectures`;
  return (
    <section aria-label="녹음 올리기" className="relative z-30 border-b border-line bg-bg">
      <div className="mx-auto flex max-w-[1200px] items-center gap-2 pr-2 pl-4">
        <Link
          href={href}
          onClick={done ? dismissLectureUpload : undefined}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-sm text-fg"
        >
          <span
            className={failed ? "shrink-0 font-semibold text-urgent" : "shrink-0 font-semibold"}
          >
            {headlineOf(upload)}
          </span>
          <span className="hidden min-w-0 flex-1 truncate text-fg-muted sm:block">
            {upload.title}
          </span>
          <span className="ml-auto shrink-0 tabular-nums text-accent">
            {failed ? "다시 시도" : done ? "정리 보기" : upload.uploadAudio ? `${percent}%` : ""}
          </span>
        </Link>
        {done ? (
          <button
            type="button"
            onClick={dismissLectureUpload}
            aria-label="알림 닫기"
            className="grid h-11 w-11 shrink-0 place-items-center text-fg-muted"
          >
            <X size={16} aria-hidden />
          </button>
        ) : null}
      </div>
      <div
        aria-hidden
        className={`absolute inset-x-0 bottom-0 h-0.5 origin-left transition-transform duration-300 ease-out ${failed ? "bg-urgent" : "bg-accent"}`}
        style={{ transform: `scaleX(${percent / 100})` }}
      />
    </section>
  );
}
