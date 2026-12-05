import { NextResponse } from "next/server";
import { z } from "zod";
import { tryGetOwnerId } from "@/lib/auth";
import { examFail, examFailure, examHeaders } from "@/lib/course-exam-http";
import { getExamProfile, getExamSources } from "@/lib/data/course-exams";
import { summarizeExamSkills } from "@/lib/exam-progress";
import { QuizQuestion } from "@/lib/schemas";
import { getAdminSupabase } from "@/lib/supabase/admin";
export const runtime = "nodejs";
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const owner = await tryGetOwnerId();
  if (!owner) return examFail("로그인이 필요해요.", 401);
  const { id } = await params;
  const examId = new URL(req.url).searchParams.get("examId");
  if (!z.uuid().safeParse(id).success || (examId && !z.uuid().safeParse(examId).success))
    return examFail("과목·시험 주소를 확인해주세요.", 400);
  try {
    await getExamSources(owner, id);
    const profile = await getExamProfile(owner, id, examId);
    const admin = getAdminSupabase();
    const { data: quizzes, error } = await admin
      .from("quizzes")
      .select("id,questions")
      .eq("owner_id", owner)
      .eq("course_id", id)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) return examFail("시험 연습 기록을 불러오지 못했어요.", 503);
    const parsed = (quizzes ?? []).flatMap((q) => {
      const p = z.array(QuizQuestion).safeParse(q.questions);
      return p.success ? [{ id: q.id, questions: p.data }] : [];
    });
    const attempts = parsed.length
      ? await admin
          .from("quiz_attempts")
          .select("id,quiz_id,created_at,results")
          .eq("owner_id", owner)
          .in(
            "quiz_id",
            parsed.map((q) => q.id),
          )
          .order("created_at", { ascending: false })
          .limit(1000)
      : { data: [], error: null };
    if (attempts.error) return examFail("풀이 결과를 불러오지 못했어요.", 503);
    return NextResponse.json(
      {
        ok: true,
        skills: summarizeExamSkills(profile.items, parsed, attempts.data ?? [], examId),
        scope:
          "최근 100개 문제 세트·1,000개 풀이 기록에서 문제별 마지막 판정을 집계합니다. 미응답과 세부 평가 보류는 제외합니다.",
      },
      { headers: examHeaders },
    );
  } catch (e) {
    return examFailure(e);
  }
}
