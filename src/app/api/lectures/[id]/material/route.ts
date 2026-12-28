import { NextResponse } from "next/server";
import { z } from "zod";
import { getOwnerId, UnauthorizedError } from "@/lib/auth";
import { syncLectureMaterial } from "@/lib/data/lecture-recordings";
import { logServerError } from "@/lib/server-log";

export const runtime = "nodejs";

/** Makes the lecture usable for questions and AI chat; lectures from before 0072 have none yet. */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  let ownerId: string;
  try {
    ownerId = await getOwnerId();
  } catch (e) {
    if (e instanceof UnauthorizedError)
      return NextResponse.json({ ok: false, error: e.message }, { status: 401 });
    throw e;
  }
  const id = z
    .string()
    .uuid()
    .safeParse((await ctx.params).id);
  if (!id.success)
    return NextResponse.json({ ok: false, error: "잘못된 주소예요." }, { status: 400 });
  try {
    const materialId = await syncLectureMaterial(ownerId, id.data);
    return materialId
      ? NextResponse.json({ ok: true, materialId })
      : NextResponse.json(
          { ok: false, error: "받아쓰기가 끝난 뒤에 쓸 수 있어요." },
          { status: 409 },
        );
  } catch (e) {
    logServerError("[lecture] study material failed", e);
    return NextResponse.json(
      { ok: false, error: "수업 내용을 준비하지 못했어요. 잠시 후 다시 시도해 주세요." },
      { status: 500 },
    );
  }
}
