import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { AppleShell } from "@/components/apple-shell";
import { BackLink } from "@/components/page-header";
import { tryGetOwnerId } from "@/lib/auth";
import { eventIdsAmong } from "@/lib/data/events";
import { getLatestJob } from "@/lib/data/jobs";
import { getLectureRecording, listCourseMaterialsForLecture } from "@/lib/data/lecture-recordings";
import { getCourseByRouteKey } from "@/lib/data/materials";
import { listQuizzesForMaterial } from "@/lib/data/quizzes";
import { announcementEventIds } from "@/lib/lecture-notes-text";
import { LectureView } from "./lecture-view";

export const dynamic = "force-dynamic";

export default async function LectureDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ course: string; lecture: string }>;
  searchParams: Promise<{ notice?: string; t?: string }>;
}) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");
  const { course: courseKey, lecture } = await params;
  const id = z.string().uuid().safeParse(lecture);
  if (!id.success) notFound();
  const course = await getCourseByRouteKey({ ownerId, key: decodeURIComponent(courseKey) });
  if (!course) notFound();
  const recording = await getLectureRecording({ ownerId, id: id.data });
  if (!recording || recording.courseId !== course.id) notFound();
  const { materialId } = recording;
  const [materials, quizzes, job, calendarIds, query] = await Promise.all([
    listCourseMaterialsForLecture(ownerId, course.id),
    materialId ? listQuizzesForMaterial({ ownerId, materialId, limit: 10 }) : [],
    materialId ? getLatestJob({ ownerId, materialId, tool: "quiz" }) : null,
    eventIdsAmong(
      ownerId,
      announcementEventIds(recording.id, recording.notes?.announcements ?? []),
    ),
    searchParams,
  ]);
  const startAt = Number(query.t);

  return (
    <AppleShell width="wide">
      <BackLink
        href={`/dashboard/study/${course.id}/lectures`}
        label={`${course.name} 강의 녹음`}
        className="mb-5"
      />
      <LectureView
        course={{ id: course.id, name: course.name, color: course.color }}
        initial={recording}
        materials={materials.map((m) => ({ id: m.id, title: m.title }))}
        quizzes={quizzes.map(({ id, questionCount, attemptCount, wrongCount }) => ({
          id,
          questionCount,
          attemptCount,
          wrongCount,
        }))}
        quizJobId={job && (job.status === "pending" || job.status === "running") ? job.id : null}
        calendarIds={calendarIds}
        startAt={query.t && startAt >= 0 ? startAt : null}
        notice={query.notice === "retry" ? "retry" : null}
      />
    </AppleShell>
  );
}
