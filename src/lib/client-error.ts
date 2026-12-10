/**
 * What a student sees when a request from the browser fails.
 *
 * Our API routes return Korean messages meant for students, so those pass through. Browser and
 * runtime errors ("Failed to fetch", "Unexpected end of JSON input" when a gateway returns an
 * HTML or empty body) are English and say nothing useful, so they become the given fallback.
 */
export function clientErrorMessage(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message.trim() : "";
  return /[가-힣]/.test(message) ? message : fallback;
}
