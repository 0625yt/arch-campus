import { NextResponse } from "next/server";
import { z } from "zod";
import { getOwnerId, UnauthorizedError } from "@/lib/auth";
import { findQuestionSource } from "@/lib/data/quiz-source";

/** Which material a question came from, for opening its page or chat after an answer. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  let ownerId: string;
  try {
    ownerId = await getOwnerId();
  } catch (e) {
    if (e instanceof UnauthorizedError)
      return NextResponse.json({ ok: false, error: e.message }, { status: 401 });
    throw e;
  }
  const quizId = z
    .string()
    .uuid()
    .safeParse((await ctx.params).id);
  const questionId = z.coerce
    .number()
    .int()
    .positive()
    .safeParse(new URL(req.url).searchParams.get("question"));
  if (!quizId.success || !questionId.success)
    return NextResponse.json({ ok: false, error: "잘못된 요청이에요" }, { status: 400 });
  const source = await findQuestionSource({
    ownerId,
    quizId: quizId.data,
    questionId: questionId.data,
  });
  if (!source)
    return NextResponse.json({ ok: false, error: "자료를 찾을 수 없어요" }, { status: 404 });
  return NextResponse.json({ ok: true, ...source });
}
