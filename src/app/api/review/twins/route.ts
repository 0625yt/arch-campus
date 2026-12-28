import { NextResponse } from "next/server";
import { AI_RESERVE_USD } from "@/lib/ai-budget";
import { getOwnerId, UnauthorizedError } from "@/lib/auth";
import {
  getExamFocus,
  isLoopDue,
  leaseTwins,
  listLoopItems,
  releaseTwins,
} from "@/lib/data/wrong-loop";
import { guardRateLimit } from "@/lib/ratelimit";
import { generateTwinQuestions } from "@/lib/services/twin-questions";
import { orderLoopItems } from "@/lib/wrong-loop";

export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * Makes the similar new questions for today's "twin" steps that have none yet. AI cost is
 * spent only here, on the student's tap; retrying the same question never calls a model.
 */
export async function POST() {
  let ownerId: string;
  try {
    ownerId = await getOwnerId();
  } catch (error) {
    if (error instanceof UnauthorizedError)
      return NextResponse.json({ ok: false, error: error.message }, { status: 401 });
    throw error;
  }

  let items: Awaited<ReturnType<typeof listLoopItems>>;
  try {
    items = await listLoopItems(ownerId, { strict: true });
  } catch {
    return NextResponse.json(
      { ok: false, error: "오늘 풀 문제를 불러오지 못했어요. 잠시 후 다시 해 주세요." },
      { status: 503 },
    );
  }
  const now = Date.now();
  const waiting = items.filter(
    (item) => item.stage === "twin" && !item.twinQuizId && isLoopDue(item, now),
  );
  if (!waiting.length) return NextResponse.json({ ok: true, made: 0, skipped: 0 });

  const blocked = await guardRateLimit("ai", ownerId, { aiReserveUsd: AI_RESERVE_USD.quiz });
  if (blocked) return blocked;

  const leased = await leaseTwins(
    ownerId,
    waiting.map((item) => item.id),
  );
  if (!leased)
    return NextResponse.json(
      { ok: false, error: "비슷한 문제를 만들지 못했어요. 잠시 후 다시 해 주세요." },
      { status: 503 },
    );
  if (!leased.ids.length)
    return NextResponse.json(
      { ok: false, error: "지금 만들고 있어요. 잠시 후 새로고침해 주세요." },
      { status: 409 },
    );

  let result: Awaited<ReturnType<typeof generateTwinQuestions>>;
  try {
    const mine = waiting.filter((item) => leased.ids.includes(item.id));
    const ordered = orderLoopItems(mine, await getExamFocus(ownerId));
    result = await generateTwinQuestions({ ownerId, items: ordered });
  } finally {
    await releaseTwins(ownerId, leased);
  }
  if (!result.ok)
    return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  return NextResponse.json({ ok: true, made: result.made, skipped: result.skipped });
}
