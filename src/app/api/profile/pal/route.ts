import { NextResponse } from "next/server";
import { tryGetOwnerId } from "@/lib/auth";
import { savePal } from "@/lib/data/pal";
import { parsePal } from "@/lib/pal";

export const runtime = "nodejs";

/** Saves the student's pal. Unknown values fall back to the default (see parsePal). */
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
  if (!(await savePal(ownerId, pal))) {
    return NextResponse.json(
      { ok: false, error: "저장하지 못했어요. 잠시 뒤에 다시 해 주세요." },
      { status: 500 },
    );
  }
  return NextResponse.json({ ok: true, pal });
}
