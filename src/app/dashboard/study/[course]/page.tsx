import { notFound, redirect } from "next/navigation";
import { tryGetOwnerId } from "@/lib/auth";
import { getCourseByRouteKey, listCoursesWithMaterialCount } from "@/lib/data/materials";
import { getCourseSafetyDetail } from "@/lib/data/semester-safety";
import { getCourseProgress } from "@/lib/data/study-progress";
import { parseStudyPeriod } from "@/lib/study-period";
import { CourseSpace } from "./course-space";

export const dynamic = "force-dynamic";

export default async function CourseDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ course: string }>;
  searchParams: Promise<{ period?: string }>;
}) {
  const { course: courseParam } = await params;
  const courseKey = decodeURIComponent(courseParam);
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");

  const [course, allCourses] = await Promise.all([
    getCourseByRouteKey({ ownerId, key: courseKey }),
    listCoursesWithMaterialCount({ ownerId }),
  ]);
  if (!course) notFound();
  const period = parseStudyPeriod((await searchParams).period);
  const [safety, progress] = await Promise.all([
    getCourseSafetyDetail(ownerId, course.id, course.materials),
    getCourseProgress(ownerId, course.id, course.materials),
  ]);
  const moveTargets = allCourses
    .filter((c) => c.id !== course.id)
    .map((c) => ({ id: c.id, name: c.name }));

  return (
    <CourseSpace
      course={course}
      safety={safety}
      progress={progress}
      period={period}
      moveTargets={moveTargets}
    />
  );
}
