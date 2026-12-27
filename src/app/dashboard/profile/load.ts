import "server-only";
import { archStage } from "@/lib/course-arch";
import { deriveCourseSteps } from "@/lib/course-steps";
import { listCoursesGrouped } from "@/lib/data/materials";
import { getPal, getPalDay, getPalStats } from "@/lib/data/pal";
import { getProfile } from "@/lib/data/profile";
import { getStudyProgress } from "@/lib/data/study-progress";
import { DEFAULT_PAL, earnedRewards, wearable } from "@/lib/pal";
import { inferSemester } from "@/lib/semester";
import type { NextArch } from "./edit/pal-editor";
import type { ProfileArch } from "./profile-view";

const EMPTY = { materials: 0, summarized: 0, quizzes: 0, dueCards: 0, retention: null };

/** Everything the profile and the editor show, read once for the owner. */
export async function loadProfile(ownerId: string) {
  const progressRead = getStudyProgress(ownerId);
  const [profile, stored, stats, day, courses, progress] = await Promise.all([
    getProfile(ownerId),
    getPal(ownerId),
    getPalStats(ownerId, new Date(), progressRead),
    getPalDay(ownerId),
    listCoursesGrouped({ ownerId }).catch(() => ({ semester: [], personal: [] })),
    progressRead.catch(() => ({}) as Awaited<typeof progressRead>),
  ]);
  const earned = earnedRewards(stats);
  const pal = wearable(stored ?? DEFAULT_PAL, earned);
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
  const open = arches.filter((a) => a.stage < 4).sort((a, b) => b.stage - a.stage)[0];
  let nextArch: NextArch | null = null;
  if (open) {
    const step = deriveCourseSteps(open.id, progress[open.id] ?? EMPTY);
    nextArch = {
      name: open.name,
      color: open.color,
      stage: open.stage,
      cta: step.cta,
      href: step.href,
    };
  }
  const name = profile?.displayName || profile?.email?.split("@")[0] || "나";
  const meta =
    [profile?.university, profile?.department, profile?.year ? `${profile.year}학년` : null]
      .filter(Boolean)
      .join(" ") || null;
  return { name, meta, pal, stats, earned: [...earned], day, arches, nextArch };
}
