import { studentMessage } from "@/lib/student-error";

/**
 * What a student sees when a request from the browser fails.
 *
 * Our API routes return Korean messages meant for students, so those pass through. Browser and
 * runtime errors ("Failed to fetch", "Unexpected end of JSON input" when a gateway returns an
 * HTML or empty body) and raw causes behind a Korean prefix become the given fallback.
 */
export function clientErrorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof Error)) return fallback;
  return studentMessage(error, fallback, { hints: false });
}
