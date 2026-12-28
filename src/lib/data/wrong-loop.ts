import "server-only";
import { getExamProfile } from "@/lib/data/course-exams";
import { listUpcomingEvents } from "@/lib/data/events";
import { dateKeyToDayNumber, kstDateKey } from "@/lib/kst";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/types";
import { acceptedLoopState, type LoopStage, type LoopState, nextLoopState } from "@/lib/wrong-loop";

/**
 * Storage for the wrong-answer graduation loop (supabase/migrations/0064). Every query is
 * scoped to the session's owner id; writes go through the service role only.
 */
interface ProgressRow {
  id: string;
  quiz_id: string;
  question_id: number;
  topic: string | null;
  stage: LoopStage;
  due_at: string;
  misses: number;
  twin_quiz_id: string | null;
  twin_question_id: number | null;
  graduated_at: string | null;
  last_graded_at: string | null;
}

const PROGRESS_COLUMNS =
  "id, quiz_id, question_id, topic, stage, due_at, misses, twin_quiz_id, twin_question_id, graduated_at, last_graded_at";

function toState(row: ProgressRow): LoopState {
  return {
    stage: row.stage,
    dueAt: row.due_at,
    misses: row.misses,
    twinQuizId: row.twin_quiz_id,
    twinQuestionId: row.twin_question_id,
    graduatedAt: row.graduated_at,
    lastGradedAt: row.last_graded_at,
  };
}

function toColumns(state: LoopState, at: string) {
  return {
    stage: state.stage,
    due_at: state.dueAt,
    misses: state.misses,
    twin_quiz_id: state.twinQuizId,
    twin_question_id: state.twinQuestionId,
    graduated_at: state.graduatedAt,
    last_graded_at: state.lastGradedAt,
    updated_at: at,
  };
}

export interface LoopGrade {
  questionId: number;
  correct: boolean;
  topic?: string | null;
}

/**
 * Moves the loop after answers on one quiz were graded. An answer on a twin question moves
 * the original it was made for, and never opens a loop of its own: a missed twin sends the
 * original back to "retry" instead. Failures are logged and swallowed, like review cards:
 * grading must not fail because the loop could not be saved.
 */
export async function applyWrongLoop(opts: {
  ownerId: string;
  quizId: string;
  grades: LoopGrade[];
  at?: Date;
}): Promise<void> {
  if (!opts.grades.length) return;
  const at = opts.at ?? new Date();
  const ids = [...new Set(opts.grades.map((g) => g.questionId))];
  try {
    const admin = getAdminSupabase();
    const [{ data: quiz, error: quizError }, originals, twins] = await Promise.all([
      admin
        .from("quizzes")
        .select("mode")
        .eq("id", opts.quizId)
        .eq("owner_id", opts.ownerId)
        .maybeSingle(),
      admin
        .from("wrong_answer_progress")
        .select(PROGRESS_COLUMNS)
        .eq("owner_id", opts.ownerId)
        .eq("quiz_id", opts.quizId)
        .in("question_id", ids),
      admin
        .from("wrong_answer_progress")
        .select(PROGRESS_COLUMNS)
        .eq("owner_id", opts.ownerId)
        .eq("twin_quiz_id", opts.quizId)
        .in("twin_question_id", ids),
    ]);
    // A failed read must not be mistaken for "no progress yet": that would reset the loop.
    if (quizError || !quiz || originals.error || twins.error) {
      console.error("[wrong-loop] read failed");
      return;
    }
    // Questions copied from an uploaded past exam stay out: no similar question is made from them.
    if (quiz.mode === "extracted") return;
    // A twin quiz only moves the originals it was made for (handled above), never opens a loop.
    const isTwinQuiz = quiz.mode === "twin";

    const originalByQuestion = new Map(
      ((originals.data ?? []) as ProgressRow[]).map((row) => [row.question_id, row]),
    );
    const twinByQuestion = new Map(
      ((twins.data ?? []) as ProgressRow[]).map((row) => [row.twin_question_id, row]),
    );
    const atIso = at.toISOString();
    const updates: Array<{ id: string; values: ReturnType<typeof toColumns> }> = [];
    const inserts: Database["public"]["Tables"]["wrong_answer_progress"]["Insert"][] = [];
    for (const grade of dedupeLast(opts.grades)) {
      const twinOf = twinByQuestion.get(grade.questionId);
      if (twinOf) {
        const next = nextLoopState(toState(twinOf), { ...grade, at, via: "twin" });
        if (next) updates.push({ id: twinOf.id, values: toColumns(next, atIso) });
        continue;
      }
      if (isTwinQuiz) continue;
      const row = originalByQuestion.get(grade.questionId);
      const next = nextLoopState(row ? toState(row) : null, { ...grade, at, via: "original" });
      if (!next) continue;
      if (row) updates.push({ id: row.id, values: toColumns(next, atIso) });
      else
        inserts.push({
          owner_id: opts.ownerId,
          quiz_id: opts.quizId,
          question_id: grade.questionId,
          topic: grade.topic?.trim().slice(0, 60) || null,
          ...toColumns(next, atIso),
        });
    }
    const writes = [
      ...updates.map(({ id, values }) =>
        admin
          .from("wrong_answer_progress")
          .update(values)
          .eq("id", id)
          .eq("owner_id", opts.ownerId),
      ),
      ...(inserts.length
        ? [
            admin
              .from("wrong_answer_progress")
              // A concurrent grade of the same miss already opened the loop: keep that row.
              .upsert(inserts, {
                onConflict: "owner_id,quiz_id,question_id",
                ignoreDuplicates: true,
              }),
          ]
        : []),
    ];
    const results = await Promise.all(writes);
    if (results.some((result) => result.error)) console.error("[wrong-loop] write failed");
  } catch {
    // Error details can carry row data: log only that it failed.
    console.error("[wrong-loop] failed");
  }
}

/**
 * Self-assessment on one answer. Accepting undoes the miss the grader recorded; undoing the
 * acceptance records the miss again. Failures are logged and swallowed like applyWrongLoop.
 */
export async function applySelfAssessedLoop(opts: {
  ownerId: string;
  quizId: string;
  questionId: number;
  accepted: boolean;
  topic?: string | null;
}): Promise<void> {
  if (!opts.accepted) {
    await applyWrongLoop({
      ownerId: opts.ownerId,
      quizId: opts.quizId,
      grades: [{ questionId: opts.questionId, correct: false, topic: opts.topic }],
    });
    return;
  }
  try {
    const admin = getAdminSupabase();
    const [twins, originals] = await Promise.all([
      admin
        .from("wrong_answer_progress")
        .select(PROGRESS_COLUMNS)
        .eq("owner_id", opts.ownerId)
        .eq("twin_quiz_id", opts.quizId)
        .eq("twin_question_id", opts.questionId),
      admin
        .from("wrong_answer_progress")
        .select(PROGRESS_COLUMNS)
        .eq("owner_id", opts.ownerId)
        .eq("quiz_id", opts.quizId)
        .eq("question_id", opts.questionId),
    ]);
    if (twins.error || originals.error) {
      console.error("[wrong-loop] self-assess read failed");
      return;
    }
    const twinOf = (twins.data as ProgressRow[] | null)?.[0];
    const row = twinOf ?? (originals.data as ProgressRow[] | null)?.[0];
    if (!row) return;
    const at = new Date();
    const next = acceptedLoopState(toState(row), at, twinOf ? "twin" : "original");
    if (!next) return;
    const query = admin.from("wrong_answer_progress");
    const { error } =
      next === "delete"
        ? await query.delete().eq("id", row.id).eq("owner_id", opts.ownerId)
        : await query
            .update(toColumns(next, at.toISOString()))
            .eq("id", row.id)
            .eq("owner_id", opts.ownerId);
    if (error) console.error("[wrong-loop] self-assess write failed");
  } catch {
    console.error("[wrong-loop] self-assess failed");
  }
}

/** One grade per question: the last one wins, as it does in the attempt. */
function dedupeLast(grades: LoopGrade[]): LoopGrade[] {
  return [...new Map(grades.map((grade) => [grade.questionId, grade])).values()];
}

export interface LoopItem {
  id: string;
  quizId: string;
  questionId: number;
  topic: string;
  stage: LoopStage;
  dueAt: string;
  misses: number;
  twinQuizId: string | null;
  twinQuestionId: number | null;
  quizTitle: string;
  courseId: string | null;
  materialId: string | null;
}

export class LoopDataUnavailableError extends Error {
  constructor(source: string) {
    super(`wrong loop data unavailable: ${source}`);
    this.name = "LoopDataUnavailableError";
  }
}

/**
 * Every loop row of the owner, graduated ones included (for the per-topic counts).
 * `strict` throws on a read failure so a page can say "could not load" instead of "nothing".
 */
export async function listLoopItems(
  ownerId: string,
  opts: { strict?: boolean } = {},
): Promise<LoopItem[]> {
  const admin = getAdminSupabase();
  const { data: rows, error } = await admin
    .from("wrong_answer_progress")
    .select(PROGRESS_COLUMNS)
    .eq("owner_id", ownerId)
    .order("due_at", { ascending: true })
    .limit(5000);
  if (error) {
    if (opts.strict) throw new LoopDataUnavailableError("wrong_answer_progress");
    return [];
  }
  if (!rows?.length) return [];
  const quizIds = [...new Set((rows as ProgressRow[]).map((row) => row.quiz_id))];
  const { data: quizzes, error: quizError } = await admin
    .from("quizzes")
    .select("id, title, course_id, material_id")
    .eq("owner_id", ownerId)
    .in("id", quizIds);
  if (quizError) {
    if (opts.strict) throw new LoopDataUnavailableError("quizzes");
    return [];
  }
  const quizById = new Map((quizzes ?? []).map((quiz) => [quiz.id, quiz]));
  return (rows as ProgressRow[]).flatMap((row) => {
    const quiz = quizById.get(row.quiz_id);
    if (!quiz) return [];
    return [
      {
        id: row.id,
        quizId: row.quiz_id,
        questionId: row.question_id,
        topic: row.topic?.trim() || "기타",
        stage: row.stage,
        dueAt: row.due_at,
        misses: row.misses,
        twinQuizId: row.twin_quiz_id,
        twinQuestionId: row.twin_question_id,
        quizTitle: quiz.title,
        courseId: quiz.course_id,
        materialId: quiz.material_id,
      },
    ];
  });
}

export function isLoopDue(item: Pick<LoopItem, "stage" | "dueAt">, now = Date.now()) {
  return item.stage !== "graduated" && Date.parse(item.dueAt) <= now;
}

/** Longer than the route may run (maxDuration 120 s), so a lease never ends under a live call. */
const TWIN_LEASE_MS = 130_000;

/**
 * Takes the "twin" steps still waiting for a question, so a second tap or another device does not
 * pay for the same ones. updated_at is the lease: nothing else writes a due twin step until it is
 * answered. Its value also names the holder, so a late request cannot give back a newer lease.
 * Returns the ids taken, or null when the database failed.
 */
export async function leaseTwins(
  ownerId: string,
  ids: string[],
): Promise<{ ids: string[]; at: string } | null> {
  const now = Date.now();
  const at = new Date(now).toISOString();
  const { data, error } = await getAdminSupabase()
    .from("wrong_answer_progress")
    .update({ updated_at: at })
    .eq("owner_id", ownerId)
    .in("id", ids)
    .eq("stage", "twin")
    .is("twin_quiz_id", null)
    .lt("updated_at", new Date(now - TWIN_LEASE_MS).toISOString())
    .select("id");
  return error ? null : { ids: (data ?? []).map((row) => row.id), at };
}

/** Gives back what got no question, so the student can try again right away. */
export async function releaseTwins(
  ownerId: string,
  lease: { ids: string[]; at: string },
): Promise<void> {
  const { error } = await getAdminSupabase()
    .from("wrong_answer_progress")
    .update({ updated_at: new Date(Date.now() - TWIN_LEASE_MS - 1000).toISOString() })
    .eq("owner_id", ownerId)
    .in("id", lease.ids)
    .eq("updated_at", lease.at)
    .eq("stage", "twin")
    .is("twin_quiz_id", null);
  if (error) console.error("[wrong-loop] twin release failed");
}

export async function linkTwin(opts: {
  ownerId: string;
  progressId: string;
  twinQuizId: string;
  twinQuestionId: number;
  /** The round the twin was made for: a reset and a new twin step since then is another round. */
  dueAt: string;
}): Promise<boolean> {
  const { data, error } = await getAdminSupabase()
    .from("wrong_answer_progress")
    .update({
      twin_quiz_id: opts.twinQuizId,
      twin_question_id: opts.twinQuestionId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", opts.progressId)
    .eq("owner_id", opts.ownerId)
    // Answered wrong again while the twin was being made: that round needs a new twin.
    .eq("stage", "twin")
    .eq("due_at", opts.dueAt)
    .is("twin_quiz_id", null)
    .select("id");
  return !error && (data?.length ?? 0) > 0;
}

export const EXAM_FOCUS_DAYS = 7;

/**
 * Courses with an exam in the next EXAM_FOCUS_DAYS days, with that exam's scope materials
 * (empty when no scope was set: then the whole course counts). Empty on a read failure.
 */
export async function getExamFocus(
  ownerId: string,
  now = new Date(),
): Promise<Map<string, { scopeMaterialIds: string[]; daysLeft: number }>> {
  const focus = new Map<string, { scopeMaterialIds: string[]; daysLeft: number }>();
  try {
    const events = await listUpcomingEvents({ ownerId, limit: 80 });
    const today = dateKeyToDayNumber(kstDateKey(now));
    for (const event of events) {
      if (event.kind !== "exam" || !event.courseId) continue;
      const daysLeft = dateKeyToDayNumber(kstDateKey(event.startsAt)) - today;
      if (daysLeft < 0 || daysLeft > EXAM_FOCUS_DAYS) continue;
      const known = focus.get(event.courseId);
      if (!known || daysLeft < known.daysLeft)
        focus.set(event.courseId, { scopeMaterialIds: [], daysLeft });
    }
    await Promise.all(
      [...focus.entries()].map(async ([courseId, value]) => {
        const profile = await getExamProfile(ownerId, courseId).catch(() => null);
        if (profile) value.scopeMaterialIds = profile.scopeMaterialIds;
      }),
    );
  } catch {
    console.error("[wrong-loop] exam focus failed");
  }
  return focus;
}
