import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppleShell } from "@/components/apple-shell";
import { PageHeader } from "@/components/page-header";
import { tryGetOwnerId } from "@/lib/auth";
import {
  getLectureMinutesUsage,
  listLectureRecordings,
  purgeExpiredLectureAudio,
} from "@/lib/data/lecture-recordings";
import { getCourseByRouteKey } from "@/lib/data/materials";
import { LectureList } from "./lecture-list";
import { LectureRecorder } from "./lecture-recorder";
import { RefreshWhile } from "./refresh-while";

export const dynamic = "force-dynamic";

export default async function LectureListPage({
  params,
  searchParams,
}: {
  params: Promise<{ course: string }>;
  searchParams: Promise<{ record?: string }>;
}) {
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
  return (
    <AppleShell>
      <Link
        href={`/dashboard/study/${course.id}`}
        className="glass-card home-glass inline-flex min-h-11 max-w-full items-center gap-0.5 rounded-full! py-1 pr-4 pl-2 text-[15px] wght-600 text-accent"
      >
        <ChevronLeft size={18} className="shrink-0" aria-hidden />
        <span className="min-w-0 break-words">{course.name}</span>
      </Link>
      <PageHeader title="강의 녹음" className="mt-4 mb-5" />

      <LectureRecorder
        courseId={course.id}
        courseName={course.name}
        usage={usage}
        // Set by /dashboard/record-check, to try in-app recording on a real phone first.
        inApp={(await searchParams).record === "1" ? true : undefined}
      />
      <p className="mt-3 px-1 text-[14px] text-fg-muted">
        {usage.limitMinutes === 0
          ? "지금 요금제에는 녹음 파일 받아쓰기가 없어요. 받아쓴 글(txt)은 올릴 수 있어요."
          : `이번 달 받아쓰기 ${usage.limitMinutes}분 중 ${usage.remainingMinutes}분 남았어요`}
      </p>

      <RefreshWhile active={recordings.some((rec) => rec.status === "processing")} />
      <LectureList courseId={course.id} recordings={recordings} />
    </AppleShell>
  );
}
