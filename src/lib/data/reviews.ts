import "server-only";
import { pickTodaysCards } from "@/lib/daily-review";
import { type ReviewRating, type StoredReviewCard, scheduleReview } from "@/lib/fsrs";
import { addDaysToDateKey, kstDateKey, kstDateKeyToIso } from "@/lib/kst";
import { type MemorySummary, summarizeMemory } from "@/lib/memory-curve";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { ExamFocus } from "@/lib/wrong-loop";
import { getExtractedExam, getQuizForSolving } from "./quizzes";
import { getExamFocus, listLoopItems } from "./wrong-loop";

interface ReviewCardRow {
  id: string;
  owner_id: string;
  quiz_id: string;
  question_id: number;
  due_at: string;
  stability: number;
  difficulty: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  state: number;
  last_review_at: string | null;
  updated_at: string;
}

export interface ReviewQueueItem {
  id: string;
  quizId: string;
  quizTitle: string;
  materialId: string | null;
  courseId: string | null;
  questionId: number;
  dueAt: string;
  reps: number;
  lapses: number;
  lastReviewAt: string | null;
}

/** Days until a question first comes back: the next day when missed, later when right. */
export function firstReviewDays(questionId: number, correct: boolean): number {
  // Right answers are spread over 3 to 7 days, so a finished quiz does not return all at once.
  return correct ? 3 + (Math.abs(questionId) % 5) : 1;
}

export async function ensureReviewCards(opts: {
  ownerId: string;
  quizId: string;
  results: Array<{ questionId: number; correct: boolean; unsure?: boolean }>;
}) {
  // Right but unsure is not known yet: it comes back tomorrow like a miss.
  const correctById = new Map(opts.results.map((r) => [r.questionId, r.correct && !r.unsure]));
  if (correctById.size === 0) return;
  const admin = getAdminSupabase();
  // Never today: the student has just seen the answer, so asking again would test recall of
  // the answer, not memory. An existing card keeps its own date.
  const today = kstDateKey(new Date());
  const { error } = await admin.from("review_cards").upsert(
    [...correctById].map(([questionId, correct]) => ({
      owner_id: opts.ownerId,
      quiz_id: opts.quizId,
      question_id: questionId,
      due_at: kstDateKeyToIso(addDaysToDateKey(today, firstReviewDays(questionId, correct))),
    })),
    { onConflict: "owner_id,quiz_id,question_id", ignoreDuplicates: true },
  );
  if (error) console.error("review card seed failed", error.message);
}

export async function rateReviewCard(opts: {
  ownerId: string;
  quizId: string;
  questionId: number;
  rating: ReviewRating;
  reviewedAt?: Date;
  /** The caller already knows the question is in this quiz (it was just graded there). */
  questionChecked?: boolean;
  /** Skip a card that is not due: another request already moved it. */
  onlyIfDue?: boolean;
}) {
  const admin = getAdminSupabase();
  if (!opts.questionChecked) {
    const quiz = await getQuizForSolving({ ownerId: opts.ownerId, quizId: opts.quizId });
    const past = quiz
      ? null
      : await getExtractedExam({ ownerId: opts.ownerId, quizId: opts.quizId });
    if (!(quiz ?? past)?.questions.some((question) => question.id === opts.questionId)) return null;
  }

  // The card update and its log row are one transaction that only applies if the card is
  // still in the state it was scheduled from, so a failed log cannot leave a moved card
  // (which a retry would move again) and two ratings at once cannot both start from the
  // same state. A lost race reads the card again.
  for (let tries = 0; tries < 3; tries++) {
    const { data: existing, error: readError } = await admin
      .from("review_cards")
      .select("*")
      .eq("owner_id", opts.ownerId)
      .eq("quiz_id", opts.quizId)
      .eq("question_id", opts.questionId)
      .maybeSingle();
    // Treating a failed read as a new card would reset the stored FSRS history.
    if (readError) return null;

    if (
      opts.onlyIfDue &&
      (!existing || Date.parse(existing.due_at) > (opts.reviewedAt ?? new Date()).getTime())
    )
      return null;

    const current = existing ? rowToStored(existing as ReviewCardRow) : null;
    const scheduled = scheduleReview(current, opts.rating, opts.reviewedAt);
    // Due from the start of that day, so a card answered in the evening is ready in the morning.
    const dueAt = kstDateKeyToIso(kstDateKey(scheduled.card.dueAt));
    const { data: cardId, error } = await admin.rpc("apply_review_rating", {
      p_owner_id: opts.ownerId,
      p_quiz_id: opts.quizId,
      p_question_id: opts.questionId,
      p_expected_updated_at: existing?.updated_at ?? null,
      p_card: {
        due_at: dueAt,
        stability: scheduled.card.stability,
        difficulty: scheduled.card.difficulty,
        scheduled_days: scheduled.card.scheduledDays,
        learning_steps: scheduled.card.learningSteps,
        reps: scheduled.card.reps,
        lapses: scheduled.card.lapses,
        state: scheduled.card.state,
        last_review_at: scheduled.card.lastReviewAt,
        updated_at: scheduled.log.reviewedAt,
      },
      p_log: {
        rating: scheduled.log.rating,
        previous_state: scheduled.log.previousState,
        previous_due_at: scheduled.log.previousDueAt,
        reviewed_at: scheduled.log.reviewedAt,
        scheduled_days: scheduled.log.scheduledDays,
        stability: scheduled.log.stability,
        difficulty: scheduled.log.difficulty,
      },
    });
    if (error) return null;
    if (cardId) return { ...scheduled.card, dueAt };
  }
  return null;
}

/**
 * A review session moves its due cards on by itself: a card answered in "오늘 복습" that the
 * student did not rate gets "보통" when right ("어려움" when marked unsure) and "다시" when wrong. Without this a finished
 * card would stay due and come straight back. Cards rated by hand during the session
 * (reviewed at or after `since`) and cards not due are left alone. Returns how many moved.
 */
export async function rateUnratedDueCards(opts: {
  ownerId: string;
  quizId: string;
  results: Array<{ questionId: number; correct: boolean; unsure?: boolean }>;
  since: Date;
  now?: Date;
}): Promise<number> {
  const now = opts.now ?? new Date();
  const ratingById = new Map<number, ReviewRating>(
    opts.results.map((r) => [r.questionId, r.correct ? (r.unsure ? 2 : 3) : 1]),
  );
  if (ratingById.size === 0) return 0;
  const { data, error } = await getAdminSupabase()
    .from("review_cards")
    .select("question_id, due_at, last_review_at")
    .eq("owner_id", opts.ownerId)
    .eq("quiz_id", opts.quizId)
    .in("question_id", [...ratingById.keys()]);
  if (error) {
    console.error("[reviews] auto-rate read failed");
    return 0;
  }
  const toRate = (data ?? []).filter(
    (card) =>
      Date.parse(card.due_at) <= now.getTime() &&
      (!card.last_review_at || Date.parse(card.last_review_at) < opts.since.getTime()),
  );
  const rated = await Promise.all(
    toRate.map((card) =>
      rateReviewCard({
        ownerId: opts.ownerId,
        quizId: opts.quizId,
        questionId: card.question_id,
        rating: ratingById.get(card.question_id) ?? 1,
        reviewedAt: now,
        questionChecked: true,
        onlyIfDue: true,
      }),
    ),
  );
  return rated.filter(Boolean).length;
}

export class ReviewDataUnavailableError extends Error {
  constructor(source: string) {
    super(`review data unavailable: ${source}`);
    this.name = "ReviewDataUnavailableError";
  }
}

/**
 * `strict` makes database failures throw instead of returning an empty queue,
 * so a page can say "could not load" rather than "nothing to review".
 */
export async function listReviewQueue(
  ownerId: string,
  opts: { strict?: boolean } = {},
): Promise<ReviewQueueItem[]> {
  const admin = getAdminSupabase();
  const { data: cards, error: cardsError } = await admin
    .from("review_cards")
    .select("id, quiz_id, question_id, due_at, reps, lapses, last_review_at")
    .eq("owner_id", ownerId)
    .order("due_at", { ascending: true })
    .limit(5000);
  if (cardsError && opts.strict) throw new ReviewDataUnavailableError("review_cards");
  if (!cards?.length) return [];
  const quizIds = Array.from(new Set(cards.map((card) => card.quiz_id)));
  const { data: quizzes, error: quizzesError } = await admin
    .from("quizzes")
    .select("id, title, material_id, course_id")
    .eq("owner_id", ownerId)
    .in("id", quizIds);
  if (quizzesError && opts.strict) throw new ReviewDataUnavailableError("quizzes");
  const quizById = new Map((quizzes ?? []).map((quiz) => [quiz.id, quiz]));
  return cards.flatMap((card) => {
    const quiz = quizById.get(card.quiz_id);
    return quiz
      ? [
          {
            id: card.id,
            quizId: card.quiz_id,
            quizTitle: quiz.title,
            materialId: quiz.material_id,
            courseId: quiz.course_id,
            questionId: card.question_id,
            dueAt: card.due_at,
            reps: card.reps,
            lapses: card.lapses,
            lastReviewAt: card.last_review_at,
          },
        ]
      : [];
  });
}

export async function listDueQuestionIds(opts: { ownerId: string; quizId: string; now?: Date }) {
  const admin = getAdminSupabase();
  const { data } = await admin
    .from("review_cards")
    .select("question_id")
    .eq("owner_id", opts.ownerId)
    .eq("quiz_id", opts.quizId)
    .lte("due_at", (opts.now ?? new Date()).toISOString())
    .order("due_at", { ascending: true })
    .limit(200);
  return Array.from(new Set((data ?? []).map((card) => card.question_id)));
}

function rowToStored(row: ReviewCardRow): StoredReviewCard {
  return {
    dueAt: row.due_at,
    stability: row.stability,
    difficulty: row.difficulty,
    scheduledDays: row.scheduled_days,
    learningSteps: row.learning_steps,
    reps: row.reps,
    lapses: row.lapses,
    state: row.state,
    lastReviewAt: row.last_review_at,
  };
}

/**
 * Per-course memory estimate for the home card. Same owner-scoped admin read as
 * listReviewQueue: every query filters by the session's owner id.
 */
export async function getCourseMemory(
  ownerId: string,
  now = new Date(),
  limit = 3,
): Promise<MemorySummary> {
  const empty: MemorySummary = { courses: [], totalCards: 0, totalDue: 0 };
  const admin = getAdminSupabase();
  const [{ data: cards, error }, loopItems, examFocus] = await Promise.all([
    admin
      .from("review_cards")
      .select("quiz_id, question_id, due_at, stability, last_review_at")
      .eq("owner_id", ownerId)
      .order("due_at", { ascending: true })
      .limit(5000),
    listLoopItems(ownerId),
    getExamFocus(ownerId).catch((): ExamFocus => new Map()),
  ]);
  if (error || !cards?.length) return empty;
  const quizIds = Array.from(new Set(cards.map((card) => card.quiz_id)));
  const { data: quizzes } = await admin
    .from("quizzes")
    .select("id, course_id, material_id")
    .eq("owner_id", ownerId)
    .in("id", quizIds);
  const courseByQuiz = new Map<string, string>();
  for (const quiz of quizzes ?? []) if (quiz.course_id) courseByQuiz.set(quiz.id, quiz.course_id);
  const courseIds = Array.from(new Set(courseByQuiz.values()));
  if (courseIds.length === 0) return empty;
  const { data: courses } = await admin
    .from("courses")
    .select("id, name")
    .eq("owner_id", ownerId)
    .in("id", courseIds);
  const nameById = new Map((courses ?? []).map((course) => [course.id, course.name]));
  // The same share of a backlog as "오늘 복습", so every screen names the same number.
  const materialByQuiz = new Map((quizzes ?? []).map((quiz) => [quiz.id, quiz.material_id]));
  const dueCards = cards.map((card) => ({
    quizId: card.quiz_id,
    quizTitle: "",
    questionId: card.question_id,
    courseId: courseByQuiz.get(card.quiz_id) ?? null,
    materialId: materialByQuiz.get(card.quiz_id) ?? null,
    dueAt: card.due_at,
    lastReviewAt: card.last_review_at,
  }));
  const today = new Set(pickTodaysCards(loopItems, dueCards, examFocus, now.getTime()).cards);
  return summarizeMemory(
    cards.flatMap((card, index) => {
      const courseId = courseByQuiz.get(card.quiz_id);
      const courseName = courseId ? nameById.get(courseId) : undefined;
      return courseId && courseName
        ? [
            {
              courseId,
              courseName,
              dueAt: card.due_at,
              stability: card.stability,
              lastReviewAt: card.last_review_at,
              held: !today.has(dueCards[index]),
            },
          ]
        : [];
    }),
    now,
    limit,
  );
}
