import { redirect } from "next/navigation";
import {
  academicTermKey,
  inferAcademicTerm,
  isCourseInTerm,
  parseAcademicTermKey,
} from "@/lib/academic";
import { tryGetOwnerId } from "@/lib/auth";
import { listCourseWeights } from "@/lib/data/course-weights";
import { listCoursesGrouped } from "@/lib/data/materials";
import { getSemesterGoal } from "@/lib/data/semester-goals";
import { Gradebook } from "./gradebook";

export const dynamic = "force-dynamic";

export default async function GradesPage({
  searchParams,
}: {
  searchParams: Promise<{ term?: string }>;
}) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");
  const grouped = await listCoursesGrouped({ ownerId });
  const inferred = inferAcademicTerm();
  const requested = parseAcademicTermKey((await searchParams).term);
  const selected = requested ?? inferred;
  const [goal, weights] = await Promise.all([
    getSemesterGoal({ ownerId, year: selected.year, term: selected.term }),
    listCourseWeights({
      ownerId,
      courseIds: grouped.semester
        .filter((course) => isCourseInTerm(course, selected.year, selected.term))
        .map((course) => course.id),
    }),
  ]);

  return (
    <Gradebook
      initialCourses={grouped.semester}
      selectedKey={academicTermKey(selected.year, selected.term)}
      initialGoal={goal}
      courseWeights={Object.fromEntries(weights)}
    />
  );
}
