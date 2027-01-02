import { redirect } from "next/navigation";
import {
  academicTermLabel,
  inferAcademicTerm,
  isCourseInTerm,
  parseAcademicTermKey,
} from "@/lib/academic";
import { tryGetOwnerId } from "@/lib/auth";
import { listCoursesGrouped } from "@/lib/data/materials";
import { getProfile } from "@/lib/data/profile";
import { ImportTabs } from "./import-tabs";

export const dynamic = "force-dynamic";

export default async function CalendarImportPage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string; term?: string }>;
}) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");

  const { kind, term } = await searchParams;
  const initialKind = kind === "syllabus" ? "syllabus" : "timetable";
  const defaultTerm = parseAcademicTermKey(term);

  const [grouped, profile] = await Promise.all([
    listCoursesGrouped({ ownerId }),
    getProfile(ownerId),
  ]);
  const existingCourseCount = grouped.semester.length;
  const shownTerm = defaultTerm ?? inferAcademicTerm();
  const termCourseCount = grouped.semester.filter((course) =>
    isCourseInTerm(course, shownTerm.year, shownTerm.term),
  ).length;
  // Only an exact match: other schools with a similar name keep different period times.
  const defaultPeriodSchedule = /^삼육대(학교)?$/.test(profile?.university?.trim() ?? "")
    ? "syu"
    : "";

  return (
    <div>
      <div className="mx-auto w-full max-w-[920px] px-5 pb-24 pt-6 sm:px-10 sm:pt-8 md:px-12">
        <ImportTabs
          initialKind={initialKind}
          existingCourseCount={existingCourseCount}
          termCourseCount={termCourseCount}
          termLabel={academicTermLabel(shownTerm.year, shownTerm.term)}
          defaultPeriodSchedule={defaultPeriodSchedule}
          defaultTerm={defaultTerm}
          ownerId={ownerId}
        />
      </div>
    </div>
  );
}
