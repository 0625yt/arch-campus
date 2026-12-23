import { NextResponse } from "next/server";
import { z } from "zod";
import { AI_RESERVE_USD } from "@/lib/ai-budget";
import { tryGetOwnerId } from "@/lib/auth";
import { examFail, examFailure, examHeaders } from "@/lib/course-exam-http";
import { getExamProfile, getExamSources } from "@/lib/data/course-exams";
import { guardRateLimit } from "@/lib/ratelimit";
import { reviewExamPlan } from "@/lib/services/exam-plan";
export const runtime = "nodejs";
export const maxDuration = 180;
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const owner = await tryGetOwnerId();
  if (!owner) return examFail("로그인이 필요해요.", 401);
  if (req.headers.get("origin") && req.headers.get("origin") !== new URL(req.url).origin)
    return examFail("서비스 화면에서 다시 요청해주세요.", 403);
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return examFail("과목 주소를 확인해주세요.", 400);
  const body = z
    .object({
      revision: z.number().int().positive(),
      examId: z.string().uuid().nullable().optional(),
    })
    .safeParse(await req.json().catch(() => null));
  if (!body.success) return examFail("저장한 시험 설정을 확인해주세요.", 400);
  try {
    const sources = await getExamSources(owner, id),
      profile = await getExamProfile(owner, id, body.data.examId);
    if (profile.revision !== body.data.revision)
      return examFail("시험 설정이 바뀌었어요. 새로고침해주세요.", 409);
    const blocked = await guardRateLimit("ai", owner, { aiReserveUsd: AI_RESERVE_USD.exam });
    if (blocked) return blocked;
    return NextResponse.json(
      { ok: true, ...(await reviewExamPlan(owner, id, profile, sources.materials)) },
      { headers: examHeaders },
    );
  } catch (e) {
    return examFailure(e);
  }
}
