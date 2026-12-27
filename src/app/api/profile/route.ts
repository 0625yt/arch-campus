import { NextResponse } from "next/server";
import { tryGetOwnerId } from "@/lib/auth";
import { getPal, getPalDay } from "@/lib/data/pal";
import { getProfile } from "@/lib/data/profile";
import { DEFAULT_PAL, palForm } from "@/lib/pal";

export async function GET() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) return NextResponse.json({ ok: false }, { status: 401 });

  const [profile, stored] = await Promise.all([getProfile(ownerId), getPal(ownerId)]);
  if (!profile) return NextResponse.json({ ok: true, profile: null });
  const pal = stored ?? DEFAULT_PAL;
  const day = pal.auto ? await getPalDay(ownerId) : null;

  return NextResponse.json({
    ok: true,
    profile: {
      displayName: profile.displayName,
      email: profile.email,
      department: profile.department,
      year: profile.year,
      pal: { form: palForm(pal, day), tone: pal.tone, face: pal.face },
    },
  });
}
