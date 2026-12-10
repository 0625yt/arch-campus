import { NextResponse } from "next/server";
import { z } from "zod";
import { getOwnerId, UnauthorizedError } from "@/lib/auth";
import { recordConsent } from "@/lib/data/consent";
import { CONSENT_VERSION } from "@/lib/legal";

export const runtime = "nodejs";

const Body = z.object({
  version: z.literal(CONSENT_VERSION),
  terms: z.literal(true),
  privacy: z.literal(true),
  age14: z.literal(true),
  expectedUserId: z.string().min(1),
});

export async function POST(req: Request) {
  let ownerId: string;
  try {
    ownerId = await getOwnerId();
  } catch (e) {
    if (e instanceof UnauthorizedError) {
      return NextResponse.json({ ok: false, error: e.message }, { status: 401 });
    }
    throw e;
  }
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "필수 항목에 모두 동의해야 시작할 수 있어요. 화면을 새로고침해 주세요." },
      { status: 400 },
    );
  }
  if (parsed.data.expectedUserId !== ownerId) {
    return NextResponse.json(
      { ok: false, error: "다른 계정으로 바뀌었어요. 화면을 새로고침해 주세요." },
      { status: 409 },
    );
  }
  try {
    await recordConsent(ownerId);
  } catch {
    console.error("[consent] save failed");
    return NextResponse.json(
      { ok: false, error: "동의 기록을 저장하지 못했어요. 잠시 후 다시 시도해 주세요." },
      { status: 500 },
    );
  }
  return NextResponse.json({ ok: true });
}
