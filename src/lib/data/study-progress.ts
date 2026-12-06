import "server-only";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getCourseMemory } from "./reviews";

export interface CourseProgress {
  materials: number;
  summarized: number;
  quizzes: number;
  dueCards: number;
  retention: number | null;
}

/**
 * Light per-course counts for the study index step bars. Owner-scoped admin reads:
 * every query filters by the session's owner id.
 */
export async function getStudyProgress(ownerId: string): Promise<Record<string, CourseProgress>> {
  const admin = getAdminSupabase();
  const [materials, summarized, quizzes, memory] = await Promise.all([
    admin
      .from("materials")
      .select("course_id")
      .eq("owner_id", ownerId)
      .not("course_id", "is", null)
      .not("type", "in", "(syllabus,exam)")
      .limit(5000),
    admin
      .from("materials")
      .select("course_id")
      .eq("owner_id", ownerId)
      .not("course_id", "is", null)
      .not("type", "in", "(syllabus,exam)")
      .not("summary_payload", "is", null)
      .limit(5000),
    admin
      .from("quizzes")
      .select("course_id")
      .eq("owner_id", ownerId)
      .not("course_id", "is", null)
      .limit(5000),
    getCourseMemory(ownerId, new Date(), 200),
  ]);
  const out: Record<string, CourseProgress> = {};
  const entry = (id: string) => {
    out[id] ??= { materials: 0, summarized: 0, quizzes: 0, dueCards: 0, retention: null };
    return out[id];
  };
  for (const row of materials.data ?? []) if (row.course_id) entry(row.course_id).materials += 1;
  for (const row of summarized.data ?? []) if (row.course_id) entry(row.course_id).summarized += 1;
  for (const row of quizzes.data ?? []) if (row.course_id) entry(row.course_id).quizzes += 1;
  for (const course of memory.courses) {
    const item = entry(course.courseId);
    item.dueCards = course.dueCount;
    item.retention = course.retention;
  }
  return out;
}
