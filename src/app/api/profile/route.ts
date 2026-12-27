import { NextResponse } from "next/server";
import { tryGetOwnerId } from "@/lib/auth";
import { getEarnedRewards, getPal, getPalDay } from "@/lib/data/pal";
import { getProfile } from "@/lib/data/profile";
import { DEFAULT_PAL, isReward, palMood, wearable } from "@/lib/pal";

export async function GET() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) return NextResponse.json({ ok: false }, { status: 401 });

  const [profile, stored] = await Promise.all([getProfile(ownerId), getPal(ownerId)]);
  if (!profile) return NextResponse.json({ ok: true, profile: null });
  const chosen = stored ?? DEFAULT_PAL;
  // Read the heavier counts only when the pal needs them.
  const usesReward = isReward(chosen.hat) || isReward(chosen.item);
  const [earned, day] = await Promise.all([
    usesReward ? getEarnedRewards(ownerId) : new Set<never>(),
    chosen.auto ? getPalDay(ownerId) : null,
  ]);
  const pal = wearable(chosen, earned);

  return NextResponse.json({
    ok: true,
    profile: {
      displayName: profile.displayName,
      email: profile.email,
      department: profile.department,
      year: profile.year,
      pal: { ...pal, face: palMood(pal, day) },
    },
  });
}
