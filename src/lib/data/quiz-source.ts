import "server-only";
import { z } from "zod";
import { findLectureByMaterial } from "@/lib/data/lecture-recordings";
import { LECTURE_MATERIAL_MIME, quoteTime } from "@/lib/lecture-material";
import { QuizQuestion } from "@/lib/schemas";
import { createSourceLocator } from "@/lib/source-grounding";
import { getAdminSupabase } from "@/lib/supabase/admin";

export interface QuestionSource {
  materialId: string;
  title: string;
  /** Set when the question came from a class: the page of that moment. */
  lecture?: { href: string; at: number };
}

const SourceFields = z.object({
  evidence: z.string().catch(""),
  evidencePage: z.number().nullable().catch(null),
  exam: QuizQuestion.shape.exam.catch(undefined),
});

/**
 * The material a question was really taken from. A quiz made from several materials stores only
 * the first one, so the quote is looked up again; the first one stands when nothing matches.
 */
export async function findQuestionSource(opts: {
  ownerId: string;
  quizId: string;
  questionId: number;
}): Promise<QuestionSource | null> {
  const admin = getAdminSupabase();
  const { data: quiz, error } = await admin
    .from("quizzes")
    .select("material_id, course_id, questions")
    .eq("id", opts.quizId)
    .eq("owner_id", opts.ownerId)
    .maybeSingle();
  if (error || !quiz || !Array.isArray(quiz.questions)) return null;
  const raw = (quiz.questions as Array<{ id?: unknown }>).find((q) => q?.id === opts.questionId);
  const question = SourceFields.safeParse(raw);
  if (!question.success) return null;

  const { evidence, evidencePage, exam } = question.data;
  const primaryId = exam?.sources[0]?.id ?? (quiz.material_id as string | null);
  if (!primaryId) return null;
  const { data: primary } = await admin
    .from("materials")
    .select("id, title, full_text, mime_type")
    .eq("id", primaryId)
    .eq("owner_id", opts.ownerId)
    .maybeSingle();
  if (!primary) return null;
  const describe = async (material: typeof primary): Promise<QuestionSource> => {
    const source = { materialId: material.id, title: material.title };
    if (material.mime_type !== LECTURE_MATERIAL_MIME) return source;
    const lecture = await findLectureByMaterial(opts.ownerId, material.id);
    // Without a course the lecture page has no address; the transcript itself still opens.
    if (!lecture?.courseId) return source;
    const at = quoteTime(lecture.transcript, evidence, evidencePage);
    return {
      ...source,
      lecture: { at, href: `/dashboard/study/${lecture.courseId}/lectures/${lecture.id}?t=${at}` },
    };
  };
  const quotedIn = (text: string | null) => {
    const found = createSourceLocator(text ?? "")(evidence);
    return found !== null && (evidencePage === null || found.page === evidencePage);
  };
  if (exam || !evidence || !quiz.course_id || quotedIn(primary.full_text)) return describe(primary);

  const { data: others } = await admin
    .from("materials")
    .select("id, title, full_text, mime_type")
    .eq("owner_id", opts.ownerId)
    .eq("course_id", quiz.course_id)
    .neq("id", primaryId);
  const match = others?.find((material) => quotedIn(material.full_text));
  return describe(match ?? primary);
}
