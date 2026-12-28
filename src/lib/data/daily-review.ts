import "server-only";
import { buildTodaysReview, type DailyReview } from "@/lib/daily-review";
import { listReviewQueue } from "./reviews";
import { getExamFocus, listLoopItems } from "./wrong-loop";

/**
 * Today's review queue for one student. `strict` throws on a read failure so a page can say
 * "could not load" instead of "nothing to review"; otherwise a failed source counts as empty.
 */
export async function loadDailyReview(
  ownerId: string,
  opts: { strict?: boolean; now?: Date } = {},
): Promise<DailyReview & { held: number }> {
  const now = opts.now ?? new Date();
  const [loopItems, cards, examFocus] = await Promise.all([
    opts.strict ? listLoopItems(ownerId, { strict: true }) : listLoopItems(ownerId).catch(() => []),
    opts.strict
      ? listReviewQueue(ownerId, { strict: true })
      : listReviewQueue(ownerId).catch(() => []),
    getExamFocus(ownerId, now),
  ]);
  return buildTodaysReview(loopItems, cards, examFocus, now.getTime());
}
