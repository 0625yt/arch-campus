import { NextResponse } from "next/server";
import { z } from "zod";
import { AI_RESERVE_USD } from "@/lib/ai-budget";
import { tryGetOwnerId } from "@/lib/auth";
import { examFail, examFailure, examHeaders } from "@/lib/course-exam-http";
import { getExamCourse } from "@/lib/data/course-exams";
import { parseDocument } from "@/lib/parsers";
import { assertDocumentContent } from "@/lib/parsers/content";
import { ParserRejectedError } from "@/lib/parsers/types";
import { guardRateLimit } from "@/lib/ratelimit";
import { analyzeExamInstructions } from "@/lib/services/exam-instructions";
import { studentMessage } from "@/lib/student-error";

export const runtime = "nodejs";
export const maxDuration = 180;
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const owner = await tryGetOwnerId();
  if (!owner) return examFail("로그인이 필요해요.", 401);
  if (req.headers.get("origin") && req.headers.get("origin") !== new URL(req.url).origin)
    return examFail("서비스 화면에서 다시 요청해주세요.", 403);
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return examFail("과목 주소를 확인해주세요.", 400);
  try {
    await getExamCourse(owner, id);
    const blocked = await guardRateLimit("ai", owner, { aiReserveUsd: AI_RESERVE_USD.wizard });
    if (blocked) return blocked;
    let text: string;
    let warnings: string[] = [];
    if (req.headers.get("content-type")?.includes("multipart/form-data")) {
      if (Number(req.headers.get("content-length") ?? 0) > 4_400_000)
        return examFail("안내 파일은 4MB 이내로 올려주세요.", 413);
      const form = await req.formData();
      const file = form.get("file");
      if (
        !(file instanceof File) ||
        file.size > 4_000_000 ||
        !/\.(pdf|png|jpe?g|webp|txt|md|docx)$/iu.test(file.name)
      )
        return examFail("4MB 이내의 PDF·이미지·텍스트·DOCX 안내 파일을 선택해주세요.", 400);
      const parsed = await parseDocument({
        ownerId: owner,
        filename: file.name,
        mimeType: file.type,
        bytes: new Uint8Array(await file.arrayBuffer()),
      });
      assertDocumentContent(parsed);
      text = parsed.sanitizedText;
      warnings = parsed.warnings ?? [];
    } else {
      const raw = await req.text();
      if (raw.length > 15000) return examFail("안내문을 12,000자 이내로 입력해주세요.", 413);
      const body = z
        .object({ text: z.string().trim().min(5).max(12000) })
        .safeParse(JSON.parse(raw));
      if (!body.success) return examFail("시험 안내를 5~12,000자로 입력해주세요.", 400);
      text = body.data.text;
    }
    if (text.length < 5 || text.length > 12000)
      return examFail(
        "안내문이 너무 짧거나 길어요. 시험 공지 부분만 12,000자 이내로 입력해주세요.",
        400,
      );
    const analyzed = await analyzeExamInstructions(owner, text);
    return NextResponse.json(
      { ok: true, text, ...analyzed, warnings: [...warnings, ...analyzed.warnings] },
      { headers: examHeaders },
    );
  } catch (e) {
    if (e instanceof ParserRejectedError)
      return examFail(
        studentMessage(e, "안내 파일을 읽지 못했어요. 다른 파일로 올려 주세요."),
        422,
      );
    if (e instanceof SyntaxError) return examFail("입력 형식을 확인해주세요.", 400);
    return examFailure(e);
  }
}
