import { NextResponse } from "next/server";
import { z } from "zod";
import { tryGetOwnerId } from "@/lib/auth";
import { examFail, examFailure, examHeaders } from "@/lib/course-exam-http";
import { createExamSet, listExamSets } from "@/lib/data/course-exams";
import { guardRateLimit } from "@/lib/ratelimit";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
export async function GET(_req: Request, { params }: Context) {
  const owner = await tryGetOwnerId();
  if (!owner) return examFail("로그인이 필요해요.", 401);
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return examFail("과목 주소를 확인해주세요.", 400);
  try {
    return NextResponse.json(
      { ok: true, exams: await listExamSets(owner, id) },
      { headers: examHeaders },
    );
  } catch (e) {
    return examFailure(e);
  }
}
export async function POST(req: Request, { params }: Context) {
  const owner = await tryGetOwnerId();
  if (!owner) return examFail("로그인이 필요해요.", 401);
  if (req.headers.get("origin") && req.headers.get("origin") !== new URL(req.url).origin)
    return examFail("서비스 화면에서 다시 요청해주세요.", 403);
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return examFail("과목 주소를 확인해주세요.", 400);
  const blocked = await guardRateLimit("default", owner);
  if (blocked) return blocked;
  const body = await req.json().catch(() => null);
  const parsed = z.object({ name: z.string().trim().min(1).max(80) }).safeParse(body);
  if (!parsed.success) return examFail("시험 이름을 1~80자로 입력해주세요.", 400);
  try {
    return NextResponse.json(
      { ok: true, examId: await createExamSet(owner, id, parsed.data.name) },
      { headers: examHeaders },
    );
  } catch (e) {
    return examFailure(e);
  }
}
