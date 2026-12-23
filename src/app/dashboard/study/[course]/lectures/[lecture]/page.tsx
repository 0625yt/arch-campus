import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { AppleShell } from "@/components/apple-shell";
import { BackLink } from "@/components/page-header";
import { tryGetOwnerId } from "@/lib/auth";
import { getLectureRecording, listCourseMaterialsForLecture } from "@/lib/data/lecture-recordings";
import { getCourseByRouteKey } from "@/lib/data/materials";
import { LectureView } from "./lecture-view";

export const dynamic = "force-dynamic";

export default async function LectureDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ course: string; lecture: string }>;
  searchParams: Promise<{ notice?: string }>;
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
  const materials = (await listCourseMaterialsForLecture(ownerId, course.id)).map((m) => ({
    id: m.id,
    title: m.title,
  }));

  return (
    <AppleShell width="wide">
      <BackLink
        href={`/dashboard/study/${course.id}/lectures`}
        label={`${course.name} 강의 녹음`}
        className="mb-5"
      />
      <LectureView
        courseId={course.id}
        initial={recording}
        materials={materials}
        notice={(await searchParams).notice === "retry" ? "retry" : null}
      />
    </AppleShell>
  );
}
