import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { AppleShell } from "@/components/apple-shell";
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
      <nav aria-label="현재 위치" className="mb-4 flex flex-wrap gap-1 text-sm text-fg-muted">
        <Link href="/dashboard/study" className="hover:text-fg">
          공부
        </Link>
        <span aria-hidden>/</span>
        <Link href={`/dashboard/study/${course.id}`} className="hover:text-fg">
          {course.name}
        </Link>
        <span aria-hidden>/</span>
        <Link href={`/dashboard/study/${course.id}/lectures`} className="hover:text-fg">
          강의 녹음
        </Link>
      </nav>
      <LectureView
        courseId={course.id}
        initial={recording}
        materials={materials}
        notice={(await searchParams).notice === "retry" ? "retry" : null}
      />
    </AppleShell>
  );
}
