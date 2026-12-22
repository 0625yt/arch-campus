import { ChevronLeft } from "lucide-react";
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
      <Link
        href={`/dashboard/study/${course.id}/lectures`}
        className="glass-card home-glass mb-5 inline-flex min-h-11 max-w-full items-center gap-0.5 rounded-full! py-1 pr-4 pl-2 text-[15px] wght-600 text-accent"
      >
        <ChevronLeft size={18} className="shrink-0" aria-hidden />
        <span className="min-w-0 break-words">{course.name} 강의 녹음</span>
      </Link>
      <LectureView
        courseId={course.id}
        initial={recording}
        materials={materials}
        notice={(await searchParams).notice === "retry" ? "retry" : null}
      />
    </AppleShell>
  );
}
