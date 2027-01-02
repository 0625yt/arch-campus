import { NextResponse } from "next/server";
import { tryGetOwnerId } from "@/lib/auth";
import { allowanceLeft, getPlanUsage, planLimitsEnforced } from "@/lib/plan-quota";
import { logServerError } from "@/lib/server-log";

export const runtime = "nodejs";

const PRIVATE = { "Cache-Control": "private, no-store" };

/**
 * What is left of this period's plan allowance, per meter, for the hints beside AI buttons.
 * While limits are off (the free beta) it says so and lists nothing, so no screen implies a limit
 * that is not applied.
 */
export async function GET() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) return NextResponse.json({ ok: false }, { status: 401, headers: PRIVATE });
  if (!planLimitsEnforced()) {
    return NextResponse.json({ ok: true, enforced: false, meters: {} }, { headers: PRIVATE });
  }
  try {
    const meters = allowanceLeft(await getPlanUsage(ownerId));
    return NextResponse.json({ ok: true, enforced: true, meters }, { headers: PRIVATE });
  } catch (error) {
    logServerError("[plan-usage] read failed", error);
    return NextResponse.json({ ok: false }, { status: 503, headers: PRIVATE });
  }
}
