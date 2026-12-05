import { NextResponse } from "next/server";
import { z } from "zod";
import { tryGetOwnerId } from "@/lib/auth";
import { searchUniversities, setProfileUniversity } from "@/lib/data/universities";

export async function GET(req: Request) {
  if (!(await tryGetOwnerId())) return NextResponse.json({ ok: false }, { status: 401 });
  const query = new URL(req.url).searchParams.get("q") ?? "";
  try {
    return NextResponse.json({ ok: true, schools: await searchUniversities(query) });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}

export async function PATCH(req: Request) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) return NextResponse.json({ ok: false }, { status: 401 });
  if (req.headers.get("origin") !== new URL(req.url).origin)
    return NextResponse.json({ ok: false }, { status: 403 });
  const parsed = z
    .object({ id: z.string().regex(/^[a-f\d]{24}$/u) })
    .safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false }, { status: 400 });
  try {
    const ok = await setProfileUniversity(ownerId, parsed.data.id);
    return NextResponse.json({ ok }, { status: ok ? 200 : 404 });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
