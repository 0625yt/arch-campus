import "server-only";
import { archStage } from "@/lib/course-arch";
import { listCoursesGrouped } from "@/lib/data/materials";
import { getPal, getPalDay } from "@/lib/data/pal";
import { getProfile } from "@/lib/data/profile";
import { getStudyProgress } from "@/lib/data/study-progress";
import { DEFAULT_PAL } from "@/lib/pal";
import { inferSemester } from "@/lib/semester";
import type { ProfileArch } from "./profile-view";

const EMPTY = { materials: 0, summarized: 0, quizzes: 0, dueCards: 0, retention: null };

type Profile = Awaited<ReturnType<typeof getProfile>>;

export function profileName(profile: Profile): string {
  return profile?.displayName || profile?.email?.split("@")[0] || "나";
}

/** Everything the profile shows, read once for the owner. */
export async function loadProfile(ownerId: string) {
  const [profile, stored, day, courses, progress] = await Promise.all([
    getProfile(ownerId),
    getPal(ownerId),
    getPalDay(ownerId),
    listCoursesGrouped({ ownerId }).catch(() => ({ semester: [], personal: [] })),
    getStudyProgress(ownerId).catch(() => ({}) as Awaited<ReturnType<typeof getStudyProgress>>),
  ]);
  // This semester only: the student's own pick, or the one the calendar says. Unknown terms stay.
  const term =
    profile?.semesterYear && profile.semesterTerm
      ? { year: profile.semesterYear, term: profile.semesterTerm }
      : inferSemester();
  const current = courses.semester.filter(
    (course) =>
      course.semesterYear === null ||
      course.semesterTerm === null ||
      (course.semesterYear === term.year && course.semesterTerm === term.term),
  );
  const arches: ProfileArch[] = current.slice(0, 12).map((course) => ({
    id: course.id,
    name: course.name,
    color: course.color,
    stage: archStage(course.id, progress[course.id] ?? EMPTY),
  }));
  const meta =
    [profile?.university, profile?.department, profile?.year ? `${profile.year}학년` : null]
      .filter(Boolean)
      .join(" ") || null;
  return { name: profileName(profile), meta, pal: stored ?? DEFAULT_PAL, day, arches };
}
