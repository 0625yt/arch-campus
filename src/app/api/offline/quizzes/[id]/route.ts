import { NextResponse } from "next/server";
import { tryGetOwnerId } from "@/lib/auth";
import { getQuizForOffline } from "@/lib/data/quizzes";
import { logServerError } from "@/lib/server-log";

export const runtime = "nodejs";

const PRIVATE = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * One question set with answers, for a device where the student turned offline saving on.
 * The switch lives on the device; this only serves the signed-in owner's own set.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) return NextResponse.json({ ok: false }, { status: 401, headers: PRIVATE });
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ ok: false }, { status: 404, headers: PRIVATE });
  try {
    const quiz = await getQuizForOffline({ ownerId, quizId: id });
    if (!quiz) return NextResponse.json({ ok: false }, { status: 404, headers: PRIVATE });
    return NextResponse.json({ ok: true, quiz }, { headers: PRIVATE });
  } catch (error) {
    logServerError("[offline] quiz read failed", error);
    return NextResponse.json({ ok: false }, { status: 503, headers: PRIVATE });
  }
}
