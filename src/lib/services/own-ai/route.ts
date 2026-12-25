import "server-only";
import { NextResponse } from "next/server";
import type { ZodType } from "zod";
import { getOwnerId, UnauthorizedError } from "@/lib/auth";
import { apiConsentMissing } from "@/lib/data/consent";
import type { OwnAiStep } from "@/lib/own-ai-protocol";
import { checkRateLimit } from "@/lib/ratelimit";
import { logServerError } from "@/lib/server-log";
import { studentMessage } from "@/lib/student-error";
import type { OwnAiOutcome } from "./shared";

/**
 * Shared shell of the own-AI endpoints. They never reach a paid model, so the "ai" limiter and
 * the monthly budget stay out of the way; the default limiter only stops runaway loops.
 */
export async function handleOwnAiStep<Body, Done extends { ok: true; done: true }>(
  req: Request,
  schema: ZodType<Body>,
  step: (ownerId: string, body: Body) => Promise<OwnAiOutcome<Done>>,
): Promise<NextResponse<OwnAiStep<Done>>> {
  const refuse = (status: number, error: string, headers?: Record<string, string>) =>
    NextResponse.json<OwnAiStep<Done>>({ ok: false, error }, { status, headers });
  let ownerId: string;
  try {
    ownerId = await getOwnerId();
  } catch (error) {
    if (error instanceof UnauthorizedError) return refuse(401, error.message);
    throw error;
  }
  if (await apiConsentMissing(ownerId))
    return refuse(403, "약관과 개인정보 처리방침에 동의한 뒤 다시 시도해 주세요.");
  const limit = await checkRateLimit("default", `own-ai:${ownerId}`);
  if (!limit.success)
    return refuse(
      limit.unavailable ? 503 : 429,
      "요청이 잠깐 몰렸어요. 1분 뒤에 다시 시도해 주세요.",
      limit.headers,
    );

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return refuse(
      400,
      studentMessage(parsed.error.issues[0]?.message, "입력한 내용을 다시 확인해 주세요."),
    );
  try {
    const outcome = await step(ownerId, parsed.data);
    if (outcome.status === "done") return NextResponse.json<OwnAiStep<Done>>(outcome.result);
    if (outcome.status === "pending")
      return NextResponse.json<OwnAiStep<Done>>({
        ok: true,
        done: false,
        runs: outcome.runs,
        progress: { done: outcome.done, total: outcome.total },
      });
    return NextResponse.json<OwnAiStep<Done>>(
      { ok: false, error: outcome.error, discardOutputs: outcome.discardOutputs },
      { status: outcome.httpStatus },
    );
  } catch (error) {
    logServerError("[own-ai] step failed", error);
    return refuse(500, "요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.");
  }
}
