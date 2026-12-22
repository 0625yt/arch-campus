import { ChevronRight, FileAudio } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppleShell } from "@/components/apple-shell";
import { tryGetOwnerId } from "@/lib/auth";
import {
  getLectureMinutesUsage,
  listLectureRecordings,
  purgeExpiredLectureAudio,
} from "@/lib/data/lecture-recordings";
import { getCourseByRouteKey } from "@/lib/data/materials";
import { formatClock } from "@/lib/lecture-recording";
import { LectureRecorder } from "./lecture-recorder";
import { RefreshWhile } from "./refresh-while";

export const dynamic = "force-dynamic";

const STATUS_LABEL = {
  uploading: "올리는 중",
  processing: "정리 중",
  ready: "정리 완료",
  error: "다시 시도 필요",
} as const;

export default async function LectureListPage({ params }: { params: Promise<{ course: string }> }) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");
  const course = await getCourseByRouteKey({
    ownerId,
    key: decodeURIComponent((await params).course),
  });
  if (!course) notFound();
  await purgeExpiredLectureAudio(ownerId).catch(() => undefined);
  const [recordings, usage] = await Promise.all([
    listLectureRecordings({ ownerId, courseId: course.id }),
    getLectureMinutesUsage(ownerId),
  ]);
  const dateFormat = new Intl.DateTimeFormat("ko-KR", {
    month: "long",
    day: "numeric",
    weekday: "short",
    timeZone: "Asia/Seoul",
  });

  return (
    <AppleShell>
      <nav aria-label="현재 위치" className="mb-4 flex flex-wrap gap-1 text-sm text-fg-muted">
        <Link href="/dashboard/study" className="hover:text-fg">
          공부
        </Link>
        <span aria-hidden>/</span>
        <Link href={`/dashboard/study/${course.id}`} className="hover:text-fg">
          {course.name}
        </Link>
        <span aria-hidden>/</span>
        <span aria-current="page" className="text-fg">
          강의 녹음
        </span>
      </nav>
      <header className="mb-5">
        <h1 className="text-2xl font-semibold text-fg sm:text-3xl">강의 녹음</h1>
        <p className="mt-1.5 text-sm text-fg-muted">
          녹음 파일이나 받아쓴 글을 올리면 핵심 요약, 교수님 강조 포인트를 정리하고 이 과목
          강의자료와 이어 줘요.
        </p>
      </header>

      <LectureRecorder courseId={course.id} courseName={course.name} usage={usage} />
      <p className="mt-2 text-xs text-fg-muted">
        이번 달 정확한 받아쓰기 {usage.usedMinutes}분 / {usage.limitMinutes}분 사용
      </p>

      <RefreshWhile active={recordings.some((rec) => rec.status === "processing")} />
      <section aria-labelledby="lecture-list-title" className="mt-8">
        <h2 id="lecture-list-title" className="text-base font-semibold text-fg">
          지난 녹음 <span className="text-fg-muted">{recordings.length}</span>
        </h2>
        {recordings.length === 0 ? (
          <div className="mt-3 flex items-center gap-3 rounded-xl border border-dashed border-line-strong px-4 py-6 text-sm text-fg-muted">
            <FileAudio size={18} aria-hidden />
            아직 올린 강의가 없어요. 녹음 파일이나 받아쓴 글을 올려 보세요.
          </div>
        ) : (
          <ul className="mt-3 divide-y divide-line overflow-hidden rounded-xl border border-line bg-bg">
            {recordings.map((rec) => (
              <li key={rec.id}>
                <Link
                  href={`/dashboard/study/${course.id}/lectures/${rec.id}`}
                  className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-surface focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-fg">
                      {rec.title}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-fg-muted">
                      {dateFormat.format(new Date(rec.recordedAt))} ·{" "}
                      {formatClock(rec.durationSeconds)}
                      {rec.headline ? ` · ${rec.headline}` : ""}
                    </span>
                  </span>
                  <span
                    className={
                      rec.status === "error"
                        ? "shrink-0 rounded-md bg-urgent-soft px-2 py-1 text-xs text-urgent-strong"
                        : rec.status === "ready"
                          ? "shrink-0 rounded-md bg-surface-strong px-2 py-1 text-xs text-fg-muted"
                          : "shrink-0 rounded-md bg-accent-soft px-2 py-1 text-xs text-accent"
                    }
                  >
                    {STATUS_LABEL[rec.status]}
                  </span>
                  <ChevronRight size={16} className="shrink-0 text-fg-subtle" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </AppleShell>
  );
}
