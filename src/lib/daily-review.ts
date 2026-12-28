import { addDaysToDateKey, kstDateKey, kstDateKeyToIso, kstStartOfDay } from "@/lib/kst";
import {
  buildTodaySession,
  type ExamFocus,
  inExamRange,
  kstDayStart,
  type LoopBlock,
  type LoopItemView,
  TWIN_DELAY_DAYS,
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
  lastReviewAt?: string | null;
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

/** Most memory cards asked in one day. A backlog is worked off over the next days. */
export const DAILY_MEMORY_LIMIT = 20;

/**
 * The cards without the due ones over today's limit, and how many were held back. Cards
 * already answered today use up the limit, so finishing the pile does not deal another one.
 * Questions due in the wrong-answer loop are asked there and are never held back.
 */
export function pickTodaysCards<T extends DueCard>(
  loopItems: LoopItemView[],
  cards: T[],
  examFocus: ExamFocus,
  now = Date.now(),
): { cards: T[]; held: number } {
  const startOfToday = kstStartOfDay(now).getTime();
  const loopByQuestion = new Map(
    loopItems.map((item) => [questionKey(item.quizId, item.questionId), item]),
  );
  const loopDue = new Set(
    buildTodaySession(loopItems, examFocus, now).blocks.flatMap((block) =>
      block.questionIds.map((id) => questionKey(block.quizId, id)),
    ),
  );
  const answeredToday = cards.filter((card) => {
    if (!card.lastReviewAt || Date.parse(card.lastReviewAt) < startOfToday) return false;
    // A retry answered in the loop today does not count. Its step then starts either at the
    // twin (right) or again tomorrow (missed). Any other card was asked as a memory card,
    // also one whose loop is waiting or done, or opened today by its first miss.
    const item = loopByQuestion.get(questionKey(card.quizId, card.questionId));
    if (!item) return true;
    const dueAt = Date.parse(item.dueAt);
    const today = new Date(now);
    if (item.stage === "twin") return dueAt !== Date.parse(kstDayStart(today, TWIN_DELAY_DAYS));
    if (item.stage === "retry")
      return item.misses === 1 || dueAt !== Date.parse(kstDayStart(today, 1));
    return true;
  }).length;
  const due = cards.filter(
    (card) =>
      Date.parse(card.dueAt) <= now && !loopDue.has(questionKey(card.quizId, card.questionId)),
  );
  const room = Math.max(DAILY_MEMORY_LIMIT - answeredToday, 0);
  if (due.length <= room) return { cards, held: 0 };
  const held = new Set(
    due
      .sort(
        (a, b) =>
          Number(inExamRange(b, examFocus)) - Number(inExamRange(a, examFocus)) ||
          a.dueAt.localeCompare(b.dueAt),
      )
      .slice(room),
  );
  return { cards: cards.filter((card) => !held.has(card)), held: held.size };
}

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

/** The queue every screen shows: built from today's share of the cards. */
export function buildTodaysReview(
  loopItems: LoopItemView[],
  cards: DueCard[],
  examFocus: ExamFocus,
  now = Date.now(),
): DailyReview & { held: number } {
  const picked = pickTodaysCards(loopItems, cards, examFocus, now);
  const daily = buildDailyReview(loopItems, picked.cards, examFocus, now);
  return {
    ...daily,
    held: picked.held,
    // Held-back cards are next in line tomorrow.
    nextDueAt: picked.held
      ? kstDateKeyToIso(addDaysToDateKey(kstDateKey(now), 1))
      : daily.nextDueAt,
  };
}

export const dailyBlockKey = (block: Pick<DailyReviewBlock, "kind" | "quizId">) =>
  `${block.kind}:${block.quizId}`;
