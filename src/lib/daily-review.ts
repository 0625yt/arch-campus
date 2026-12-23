import {
  buildTodaySession,
  type ExamFocus,
  inExamRange,
  type LoopBlock,
  type LoopItemView,
} from "@/lib/wrong-loop";

/**
 * "오늘 복습": the one daily review queue. It joins two schedulers that used to have their own
 * screens (no I/O here, so it can be tested on its own):
 *   - the wrong-answer loop: yesterday's misses again ("retry"), then similar new questions ("twin")
 *   - spaced repetition (FSRS): questions whose memory card is due ("memory")
 * A question that is both due in the loop and a due card today is asked once, in the loop.
 */
export interface DailyReviewBlock extends Omit<LoopBlock, "kind"> {
  kind: LoopBlock["kind"] | "memory";
}

export interface DueCard {
  quizId: string;
  quizTitle: string;
  questionId: number;
  courseId: string | null;
  materialId: string | null;
  dueAt: string;
}

export interface DailyReview {
  /** Questions to answer today, twins still to be made included, each question once. */
  total: number;
  blocks: DailyReviewBlock[];
  /** Twin steps due today whose similar question has not been made yet. */
  waitingTwins: number;
  /** Next due time after today's, for the empty state. */
  nextDueAt: string | null;
}

const questionKey = (quizId: string, questionId: number) => `${quizId}:${questionId}`;

export function buildDailyReview(
  loopItems: LoopItemView[],
  cards: DueCard[],
  examFocus: ExamFocus,
  now = Date.now(),
): DailyReview {
  const loop = buildTodaySession(loopItems, examFocus, now);
  const asked = new Set<string>();
  // Retries ask the original and twins ask the twin question: either way, once is enough.
  for (const block of loop.blocks)
    for (const id of block.questionIds) asked.add(questionKey(block.quizId, id));

  const dueCards = cards.filter((card) => Date.parse(card.dueAt) <= now);
  const memory = new Map<string, DailyReviewBlock>();
  for (const card of dueCards) {
    const key = questionKey(card.quizId, card.questionId);
    if (asked.has(key)) continue;
    asked.add(key);
    const block = memory.get(card.quizId) ?? {
      kind: "memory" as const,
      quizId: card.quizId,
      title: card.quizTitle,
      questionIds: [],
      inExam: false,
    };
    block.questionIds.push(card.questionId);
    block.inExam ||= inExamRange(card, examFocus);
    memory.set(card.quizId, block);
  }
  // Exam-range blocks first, then the biggest pile; the loop keeps its own order ahead.
  const memoryBlocks = [...memory.values()].sort(
    (a, b) => Number(b.inExam) - Number(a.inExam) || b.questionIds.length - a.questionIds.length,
  );
  const memoryCount = memoryBlocks.reduce((sum, block) => sum + block.questionIds.length, 0);

  const later = [
    loop.nextDueAt,
    ...cards.filter((card) => Date.parse(card.dueAt) > now).map((card) => card.dueAt),
  ]
    .filter((at): at is string => !!at)
    .sort();

  return {
    total: loop.total + memoryCount,
    blocks: [...loop.blocks, ...memoryBlocks],
    waitingTwins: loop.waitingTwins,
    nextDueAt: later[0] ?? null,
  };
}

export const dailyBlockKey = (block: Pick<DailyReviewBlock, "kind" | "quizId">) =>
  `${block.kind}:${block.quizId}`;
