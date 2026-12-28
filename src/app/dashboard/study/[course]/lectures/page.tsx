import { notFound, redirect } from "next/navigation";
import { AppleShell } from "@/components/apple-shell";
import { BackLink, PageHeader } from "@/components/page-header";
import { tryGetOwnerId } from "@/lib/auth";
import {
  getLectureMinutesUsage,
  listLectureRecordings,
  purgeExpiredLectureAudio,
} from "@/lib/data/lecture-recordings";
import { getCourseByRouteKey } from "@/lib/data/materials";
import { LectureExamPoints } from "./lecture-exam-points";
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
      <BackLink href={`/dashboard/study/${course.id}`} label={course.name} />
      <PageHeader title="강의 녹음" className="mt-4 mb-5" />

      <LectureRecorder
        courseId={course.id}
        courseName={course.name}
        usage={usage}
        compact={recordings.length > 0}
        // Set by /dashboard/record-check, to try in-app recording on a real phone first.
        inApp={(await searchParams).record === "1" ? true : undefined}
      />
      <p className={`mt-4 text-[14px] text-sub ${recordings.length ? "" : "text-center"}`}>
        {usage.limitMinutes === 0
          ? "지금 요금제에는 녹음 파일 받아쓰기가 없어요. 받아쓴 글(txt)은 올릴 수 있어요."
          : `이번 달 받아쓰기 ${usage.limitMinutes}분 중 ${usage.remainingMinutes}분 남았어요`}
      </p>

      <RefreshWhile active={recordings.some((rec) => rec.status === "processing")} />
      <LectureExamPoints courseId={course.id} recordings={recordings} />
      <LectureList courseId={course.id} recordings={recordings} />
    </AppleShell>
  );
}
