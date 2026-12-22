import "server-only";
import { z } from "zod";
import { parseAttemptResults } from "@/lib/attempt-results";
import { QuizQuestion, type QuizQuestionT } from "@/lib/schemas";
import type { GradedResult } from "@/lib/services/grade-quiz";
import { getAdminSupabase } from "@/lib/supabase/admin";

/**
 * Concepts a student keeps missing on one material, for the "weak spots" generation mode.
 * Built from their own attempts on quizzes of that material only: no other student's data.
 */
export interface WeakSpot {
  topic: string;
  /** Wrong answers on this topic, counting every attempt. */
  misses: number;
  /** Graded answers on this topic, counting every attempt. */
  answered: number;
  /** A few missed questions with the wrong answer the student gave (the misconception). */
  samples: Array<{ question: string; answer: string; submitted: string | null }>;
}

export interface AttemptForWeakSpots {
  quizId: string;
  createdAt: string;
  results: GradedResult[];
}

const MAX_TOPICS = 6;
const SAMPLES_PER_TOPIC = 2;

const short = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

/**
 * Ranks topics by how often the student got them wrong. A question answered correctly on its
 * latest attempt still counts its past misses, but at half weight: it is fading, not gone.
 * Pure, so it can be tested without a database.
 */
export function aggregateWeakSpots(
  quizzes: Map<string, QuizQuestionT[]>,
  attempts: AttemptForWeakSpots[],
): WeakSpot[] {
  type Stat = {
    misses: number;
    answered: number;
    latestCorrect: boolean;
    latestAt: string;
    submitted: string | null;
  };
  const perQuestion = new Map<string, Stat>();
  for (const attempt of attempts) {
    for (const result of attempt.results) {
      const key = `${attempt.quizId}:${result.questionId}`;
      const at = result.gradedAt ?? attempt.createdAt;
      const stat = perQuestion.get(key) ?? {
        misses: 0,
        answered: 0,
        latestCorrect: true,
        latestAt: "",
        submitted: null,
      };
      stat.answered++;
      if (!result.correct) stat.misses++;
      if (at >= stat.latestAt) {
        stat.latestAt = at;
        stat.latestCorrect = result.correct;
        if (!result.correct) stat.submitted = result.submitted;
      }
      perQuestion.set(key, stat);
    }
  }

  const topics = new Map<string, WeakSpot & { score: number }>();
  for (const [key, stat] of perQuestion) {
    if (!stat.misses) continue;
    const [quizId, rawId] = key.split(":");
    const question = quizzes.get(quizId)?.find((q) => q.id === Number(rawId));
    if (!question) continue;
    const topic = (question.topic ?? question.paper?.group.part ?? "").trim() || "기타";
    const spot = topics.get(topic) ?? { topic, misses: 0, answered: 0, samples: [], score: 0 };
    spot.misses += stat.misses;
    spot.answered += stat.answered;
    spot.score += stat.latestCorrect ? stat.misses / 2 : stat.misses;
    if (!stat.latestCorrect && spot.samples.length < SAMPLES_PER_TOPIC)
      spot.samples.push({
        question: short(question.stem, 200),
        answer: short(question.answer, 80),
        submitted: stat.submitted ? short(stat.submitted, 80) : null,
      });
    topics.set(topic, spot);
  }
  return [...topics.values()]
    .sort((a, b) => b.score - a.score || b.misses - a.misses)
    .slice(0, MAX_TOPICS)
    .map(({ score: _score, ...spot }) => spot);
}

/** Loads the student's weak spots on these materials. Empty on any read failure. */
export async function listWeakSpots(opts: {
  ownerId: string;
  materialIds: string[];
}): Promise<WeakSpot[]> {
  if (!opts.materialIds.length) return [];
  const admin = getAdminSupabase();
  const { data: quizRows, error: quizError } = await admin
    .from("quizzes")
    .select("id, questions")
    .eq("owner_id", opts.ownerId)
    .in("material_id", opts.materialIds)
    .order("created_at", { ascending: false })
    .limit(100);
  if (quizError || !quizRows?.length) return [];

  const quizzes = new Map<string, QuizQuestionT[]>();
  for (const row of quizRows) {
    const parsed = z.array(QuizQuestion).safeParse(row.questions);
    if (parsed.success) quizzes.set(row.id, parsed.data);
  }
  if (!quizzes.size) return [];

  const { data: attemptRows, error: attemptError } = await admin
    .from("quiz_attempts")
    .select("quiz_id, created_at, results")
    .eq("owner_id", opts.ownerId)
    .in("quiz_id", [...quizzes.keys()])
    .order("created_at", { ascending: false })
    .limit(1000);
  if (attemptError || !attemptRows) return [];

  return aggregateWeakSpots(
    quizzes,
    attemptRows.map((row) => ({
      quizId: row.quiz_id,
      createdAt: row.created_at,
      results: parseAttemptResults(row.results),
    })),
  );
}
