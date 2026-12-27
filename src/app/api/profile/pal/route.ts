import { NextResponse } from "next/server";
import { tryGetOwnerId } from "@/lib/auth";
import { getEarnedRewards, getPal, getPalDay, savePal } from "@/lib/data/pal";
import { DEFAULT_PAL, isReward, parsePal } from "@/lib/pal";

export const runtime = "nodejs";

/** The student's pal, what they have earned, and today's mood inputs. */
export async function GET() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) return NextResponse.json({ ok: false }, { status: 401 });
  const [pal, earned, day] = await Promise.all([
    getPal(ownerId),
    getEarnedRewards(ownerId),
    getPalDay(ownerId),
  ]);
  return NextResponse.json({ ok: true, pal: pal ?? DEFAULT_PAL, earned: [...earned], day });
}

export async function PUT(req: Request) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId)
    return NextResponse.json({ ok: false, error: "다시 로그인해 주세요." }, { status: 401 });
  // JSON only: a plain form from another site cannot send this without a preflight.
  if (!req.headers.get("content-type")?.includes("application/json")) {
    return NextResponse.json({ ok: false, error: "잘못된 요청이에요." }, { status: 415 });
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "잘못된 요청이에요." }, { status: 400 });
  }
  const pal = parsePal(body);
  const wanted = [pal.hat, pal.item].filter(isReward);
  if (wanted.length) {
    const earned = await getEarnedRewards(ownerId);
    if (wanted.some((reward) => !earned.has(reward))) {
      return NextResponse.json(
        { ok: false, error: "아직 받지 않은 장식이 있어요." },
        { status: 403 },
      );
    }
  }
  if (!(await savePal(ownerId, pal))) {
    return NextResponse.json(
      { ok: false, error: "저장하지 못했어요. 잠시 뒤에 다시 해 주세요." },
      { status: 500 },
    );
  }
  return NextResponse.json({ ok: true, pal });
}
