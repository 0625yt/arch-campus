import "server-only";
import stringify from "fast-json-stable-stringify";
import type { CourseExamProfileT, ExamItemT } from "@/lib/course-exam";
import { effectiveExamRequest } from "@/lib/course-exam";
import { QuizQuestion, type QuizQuestionT } from "@/lib/schemas";
import { fingerprintText } from "@/lib/services/exam-plan";
import type { QuizMaterialInput } from "@/lib/services/quiz";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";

export interface ExamDraftCache {
  load(
    item: ExamItemT,
    sources: QuizMaterialInput[],
  ): Promise<{ question: QuizQuestionT; modelId: string } | null>;
  save(
    item: ExamItemT,
    sources: QuizMaterialInput[],
    question: QuizQuestionT,
    modelId: string,
  ): Promise<void>;
  forget(item: ExamItemT, sources: QuizMaterialInput[]): Promise<void>;
}
export function createExamDraftCache(
  ownerId: string,
  courseId: string,
  profile: CourseExamProfileT,
  examId: string | null = null,
): ExamDraftCache {
  const admin = getAdminSupabase();
  const key = (item: ExamItemT, sources: QuizMaterialInput[]) =>
    fingerprintText(
      stringify({
        version: 4,
        courseId,
        examId,
        request: effectiveExamRequest(profile),
        examName: profile.examName,
        item,
        sources: sources.map((m) => ({
          id: m.materialId,
          title: m.title,
          content: fingerprintText(m.fullText),
        })),
      }),
    );
  return {
    async load(item, sources) {
      const { data, error } = await admin
        .from("course_exam_drafts")
        .select("question,model_id,expires_at")
        .eq("owner_id", ownerId)
        .eq("course_id", courseId)
        .eq("cache_key", key(item, sources))
        .maybeSingle();
      if (error) throw new Error("검수된 문항을 불러오지 못했어요.");
      if (!data || Date.parse(data.expires_at) < Date.now()) return null;
      const parsed = QuizQuestion.safeParse(data.question);
      return parsed.success &&
        parsed.data.exam &&
        (parsed.data.exam.examId ?? null) === examId &&
        parsed.data.id === item.number
        ? { question: parsed.data, modelId: data.model_id }
        : null;
    },
    async save(item, sources, question, modelId) {
      const { error } = await admin.from("course_exam_drafts").upsert({
        owner_id: ownerId,
        course_id: courseId,
        cache_key: key(item, sources),
        question: question as unknown as Json,
        model_id: modelId,
        expires_at: new Date(Date.now() + 86400000).toISOString(),
      });
      if (error) throw new Error("검수 통과 문항을 보존하지 못했어요.");
    },
    async forget(item, sources) {
      const { error } = await admin
        .from("course_exam_drafts")
        .delete()
        .eq("owner_id", ownerId)
        .eq("course_id", courseId)
        .eq("cache_key", key(item, sources));
      if (error) throw new Error("중복된 임시 문항을 교체하지 못했어요.");
    },
  };
}
