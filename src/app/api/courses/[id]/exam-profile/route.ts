import { NextResponse } from "next/server";
import { z } from "zod";
import { tryGetOwnerId } from "@/lib/auth";
import { CourseExamProfile } from "@/lib/course-exam";
import { examFail, examFailure, examHeaders } from "@/lib/course-exam-http";
import { getExamProfile, getExamSources, saveExamProfile } from "@/lib/data/course-exams";
import { guardRateLimit } from "@/lib/ratelimit";
import { fingerprintText } from "@/lib/services/exam-plan";

export const runtime = "nodejs";
const headers = examHeaders;
type Context = { params: Promise<{ id: string }> };
export async function GET(req: Request, { params }: Context) {
  const owner = await tryGetOwnerId();
  if (!owner) return examFail("로그인이 필요해요.", 401);
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return examFail("과목 주소를 확인해주세요.", 400);
  try {
    const sources = await getExamSources(owner, id);
    const examId = new URL(req.url).searchParams.get("examId");
    if (examId && !z.uuid().safeParse(examId).success)
      return examFail("시험 주소를 확인해주세요.", 400);
    const profile = await getExamProfile(owner, id, examId);
    return NextResponse.json(
      {
        ok: true,
        profile,
        course: sources.course,
        materials: sources.materials.map((m) => ({
          id: m.id,
          title: m.title,
          readable: m.readable,
          pageCount: m.page_count,
          fingerprint: fingerprintText(m.full_text ?? ""),
          week: profile.materialTags.find((t) => t.materialId === m.id)?.week ?? null,
          unit: profile.materialTags.find((t) => t.materialId === m.id)?.unit ?? "",
          version: profile.materialTags.find((t) => t.materialId === m.id)?.version ?? "",
        })),
      },
      { headers },
    );
  } catch (e) {
    return examFailure(e);
  }
}
export async function PUT(req: Request, { params }: Context) {
  const owner = await tryGetOwnerId();
  if (!owner) return examFail("로그인이 필요해요.", 401);
  if (req.headers.get("origin") && req.headers.get("origin") !== new URL(req.url).origin)
    return examFail("서비스 화면에서 다시 요청해주세요.", 403);
  const blocked = await guardRateLimit("default", owner);
  if (blocked) return blocked;
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return examFail("과목 주소를 확인해주세요.", 400);
  let body: unknown;
  try {
    const text = await req.text();
    if (text.length > 60000) return examFail("입력이 너무 길어요.", 413);
    body = JSON.parse(text);
  } catch {
    return examFail("입력을 확인해주세요.", 400);
  }
  const parsed = CourseExamProfile.safeParse(body);
  if (!parsed.success)
    return examFail(
      "문항 번호·배점·범위·기본 요청을 확인해주세요. 최대 12문항까지 저장할 수 있어요.",
      400,
    );
  const examId = new URL(req.url).searchParams.get("examId");
  if (examId && !z.uuid().safeParse(examId).success)
    return examFail("시험 주소를 확인해주세요.", 400);
  try {
    return NextResponse.json(
      { ok: true, profile: await saveExamProfile(owner, id, parsed.data, examId) },
      { headers },
    );
  } catch (e) {
    return examFailure(e);
  }
}
