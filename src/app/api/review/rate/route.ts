import { NextResponse } from "next/server";
import { z } from "zod";
import { getOwnerId, UnauthorizedError } from "@/lib/auth";
import { rateReviewCard, rateUnratedDueCards } from "@/lib/data/reviews";

export const runtime = "nodejs";

const Card = { quizId: z.string().uuid(), questionId: z.number().int().nonnegative() };
const Body = z.union([
  z.object({
    ...Card,
    rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  }),
  /** Leaving a question in a review session: its card moves on now, not when the block ends. */
  z.object({ ...Card, answeredCorrectly: z.boolean(), unsure: z.boolean().optional() }),
]);

export async function POST(req: Request) {
  let ownerId: string;
  try {
    ownerId = await getOwnerId();
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 401 });
    }
    throw error;
  }

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "복습 평가 형식이 올바르지 않아요." },
      { status: 400 },
    );
  }
  if ("answeredCorrectly" in parsed.data) {
    const { quizId, questionId, answeredCorrectly, unsure } = parsed.data;
    // Only a card that exists and is still due moves; one rated by hand already left today.
    await rateUnratedDueCards({
      ownerId,
      quizId,
      results: [{ questionId, correct: answeredCorrectly, unsure }],
      since: new Date(),
    });
    return NextResponse.json({ ok: true });
  }
  const card = await rateReviewCard({ ownerId, ...parsed.data });
  if (!card) {
    return NextResponse.json(
      { ok: false, error: "복습 일정을 저장하지 못했어요." },
      { status: 404 },
    );
  }
  return NextResponse.json({ ok: true, dueAt: card.dueAt });
}
