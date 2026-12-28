import "server-only";
import type { MemorySummary } from "@/lib/memory-curve";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getCourseMemory } from "./reviews";

export interface CourseProgress {
  materials: number;
  summarized: number;
  quizzes: number;
  /** Quizzes with no answer yet. */
  unsolved: number;
  dueCards: number;
  retention: number | null;
}

/** Only quizzes the student made to solve: extracted exams and twins have their own places. */
const isUnsolved = (quiz: { mode: string | null; quiz_attempts: unknown }) =>
  quiz.mode === "generated" && Array.isArray(quiz.quiz_attempts) && quiz.quiz_attempts.length === 0;

/**
 * Light per-course counts for the study index step bars. Owner-scoped admin reads:
 * every query filters by the session's owner id.
 */
export async function getStudyProgress(
  ownerId: string,
  /** Pass the summary when the page already reads it. */
  memoryRead?: Promise<MemorySummary>,
): Promise<Record<string, CourseProgress>> {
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
      .select("course_id, mode, quiz_attempts(id)")
      .eq("owner_id", ownerId)
      .not("course_id", "is", null)
      .limit(1, { referencedTable: "quiz_attempts" })
      .limit(5000),
    (memoryRead ?? getCourseMemory(ownerId, new Date(), 200)).catch(() => ({
      courses: [],
      totalCards: 0,
      totalDue: 0,
    })),
  ]);
  // A partial read would show wrong steps; let the page fall back instead.
  if (materials.error || summarized.error || quizzes.error)
    throw new Error("study progress read failed");
  const out: Record<string, CourseProgress> = {};
  const entry = (id: string) => {
    out[id] ??= {
      materials: 0,
      summarized: 0,
      quizzes: 0,
      unsolved: 0,
      dueCards: 0,
      retention: null,
    };
    return out[id];
  };
  for (const row of materials.data ?? []) if (row.course_id) entry(row.course_id).materials += 1;
  for (const row of summarized.data ?? []) if (row.course_id) entry(row.course_id).summarized += 1;
  for (const row of quizzes.data ?? []) {
    if (!row.course_id) continue;
    entry(row.course_id).quizzes += 1;
    if (isUnsolved(row)) entry(row.course_id).unsolved += 1;
  }
  for (const course of memory.courses) {
    const item = entry(course.courseId);
    item.dueCards = course.dueCount;
    item.retention = course.retention;
  }
  return out;
}

/** Same counts for one course page; materials come from the page's own list. */
export async function getCourseProgress(
  ownerId: string,
  courseId: string,
  materials: { type: string; hasSummary: boolean }[],
): Promise<CourseProgress> {
  const studyMaterials = materials.filter((m) => m.type !== "syllabus" && m.type !== "exam");
  const [quizzes, memory] = await Promise.all([
    getAdminSupabase()
      .from("quizzes")
      .select("mode, quiz_attempts(id)")
      .eq("owner_id", ownerId)
      .eq("course_id", courseId)
      .limit(1, { referencedTable: "quiz_attempts" })
      .limit(5000),
    getCourseMemory(ownerId, new Date(), 200).catch(() => null),
  ]);
  const course = memory?.courses.find((c) => c.courseId === courseId);
  return {
    materials: studyMaterials.length,
    summarized: studyMaterials.filter((m) => m.hasSummary).length,
    quizzes: quizzes.data?.length ?? 0,
    unsolved: (quizzes.data ?? []).filter(isUnsolved).length,
    dueCards: course?.dueCount ?? 0,
    retention: course?.retention ?? null,
  };
}
