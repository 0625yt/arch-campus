import { NextResponse } from "next/server";
import { logServerError } from "@/lib/server-log";
import { studentMessage } from "@/lib/student-error";

/**
 * A JSON error response a student can read.
 *
 * `cause` is logged in full for us and shown only when it is already a Korean sentence for
 * students (see `studentMessage`); database, storage and provider text becomes `fallback`.
 */
export function apiError(
  status: number,
  fallback: string,
  cause?: unknown,
  extra?: Record<string, unknown>,
): NextResponse {
  const message = cause === undefined ? fallback : studentMessage(cause, fallback);
  if (cause !== undefined && message !== describe(cause)) {
    logServerError("[api-error]", status, fallback, describe(cause));
  }
  return NextResponse.json({ ok: false, error: message, ...extra }, { status });
}

function describe(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  if (cause && typeof cause === "object" && "message" in cause) {
    return String((cause as { message?: unknown }).message);
  }
  return String(cause);
}
