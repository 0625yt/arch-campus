import { maskPersonalInfo } from "@/lib/sanitize";

const MAX_MESSAGE = 500;

/** One line per cause: name, code and status, plus the message with personal data masked. */
function summarize(cause: unknown): string {
  if (cause === null || cause === undefined) return String(cause);
  if (typeof cause !== "object") return maskPersonalInfo(String(cause)).slice(0, MAX_MESSAGE);
  if (Array.isArray(cause)) {
    return `[${cause.slice(0, 10).map(summarize).join(", ")}]`.slice(0, MAX_MESSAGE * 2);
  }
  const record = cause as { name?: unknown; code?: unknown; status?: unknown; message?: unknown };
  const parts = [
    typeof record.name === "string" ? record.name : null,
    typeof record.code === "string" || typeof record.code === "number"
      ? `code=${record.code}`
      : null,
    typeof record.status === "number" ? `status=${record.status}` : null,
    typeof record.message === "string"
      ? maskPersonalInfo(record.message).slice(0, MAX_MESSAGE)
      : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" ") : "[object]";
}

/**
 * Logs a server-side failure that a student only sees as a Korean sentence.
 *
 * Database and provider errors can echo row values (an email in a unique-key error, a student
 * number in a filter), so only a masked summary is logged, never the raw object.
 */
export function logServerError(tag: string, ...causes: unknown[]): void {
  const summary = causes.map(summarize).join(" | ");
  // bearer:disable javascript_lang_logger_leak
  console.error(tag, summary);
}
