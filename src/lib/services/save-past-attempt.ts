import "server-only";
import { randomUUID } from "node:crypto";
import { mergeAttemptResults, parseAttemptResults } from "@/lib/attempt-results";
import type { GradedResult } from "@/lib/services/grade-quiz";
import { getAdminSupabase } from "@/lib/supabase/admin";
/** Compare-and-set prevents simultaneous question saves from overwriting each other. */
export async function savePastAttempt(input: {
  ownerId: string;
  quizId: string;
  attemptId: string;
  result: GradedResult;
}) {
  const db = getAdminSupabase();
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = await db
      .from("quiz_attempts")
      .select("results,answers,total")
      .eq("id", input.attemptId)
      .eq("owner_id", input.ownerId)
      .eq("quiz_id", input.quizId)
      .maybeSingle();
    if (row.error) throw row.error;
    const previous = row.data ? parseAttemptResults(row.data.results) : [];
    const same = previous.find((r) => r.questionId === input.result.questionId);
    if (
      same?.submitted === input.result.submitted &&
      same.correct === input.result.correct &&
      JSON.stringify(same.selfAssessment) === JSON.stringify(input.result.selfAssessment)
    )
      return same;
    const results = mergeAttemptResults(previous, [input.result], new Date().toISOString());
    const revision = randomUUID();
    const answers = results.map((r, i) => ({
      questionId: r.questionId,
      response: r.submitted,
      ...(i === 0 ? { revision } : {}),
    }));
    const payload = {
      answers,
      results: JSON.parse(JSON.stringify(results)),
      score: results.filter((r) => r.correct).length,
      total: results.length,
      status: "completed" as const,
    };
    if (!row.data) {
      const r = await db.from("quiz_attempts").insert({
        ...payload,
        id: input.attemptId,
        owner_id: input.ownerId,
        quiz_id: input.quizId,
      });
      if (!r.error) return results.find((r) => r.questionId === input.result.questionId)!;
      if (r.error.code !== "23505") throw r.error;
      const owned = await db
        .from("quiz_attempts")
        .select("id")
        .eq("id", input.attemptId)
        .eq("owner_id", input.ownerId)
        .eq("quiz_id", input.quizId)
        .maybeSingle();
      if (!owned.data) throw new Error("풀이 기록의 소유자를 확인하지 못했어요.");
    } else {
      const rawAnswers = Array.isArray(row.data.answers) ? row.data.answers : [];
      const first = rawAnswers[0];
      const expected =
        first &&
        typeof first === "object" &&
        !Array.isArray(first) &&
        typeof first.revision === "string"
          ? first.revision
          : null;
      let update = db
        .from("quiz_attempts")
        .update(payload)
        .eq("id", input.attemptId)
        .eq("owner_id", input.ownerId)
        .eq("quiz_id", input.quizId);
      update = expected
        ? update.eq("answers->0->>revision", expected)
        : update.is("answers->0->>revision", null).eq("total", row.data.total);
      const changed = await update.select("id").maybeSingle();
      if (changed.error) throw changed.error;
      if (changed.data) return results.find((r) => r.questionId === input.result.questionId)!;
    }
  }
  throw new Error("동시에 저장 중이에요. 답안을 유지한 채 다시 확인해주세요.");
}
