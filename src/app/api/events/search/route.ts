import { NextResponse } from "next/server";
import { z } from "zod";
import { tryGetOwnerId } from "@/lib/auth";
import { searchSavedCalendarEvents } from "@/lib/data/events";

const Body = z.object({ query: z.string().trim().min(1).max(100) }).strict();
const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) return NextResponse.json({ ok: false }, { status: 401, headers });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false }, { status: 400, headers });
  try {
    return NextResponse.json(
      { ok: true, ...(await searchSavedCalendarEvents(ownerId, parsed.data.query)) },
      { headers },
    );
  } catch {
    return NextResponse.json({ ok: false }, { status: 500, headers });
  }
}
