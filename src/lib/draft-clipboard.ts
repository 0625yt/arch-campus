import { WIZARD_DRAFT_NOTICE } from "./wizard-limits";

const escapeHtml = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

/**
 * Rich-text copy of a draft: the same text with line breaks kept and every AI-draft warning
 * in bold (CLAUDE.md §4 guard 1), for pasting into Word or Docs.
 */
export function draftHtml(text: string) {
  const body = text
    .split(WIZARD_DRAFT_NOTICE)
    .map((part) => escapeHtml(part).replaceAll("\n", "<br>"))
    .join(`<strong>${escapeHtml(WIZARD_DRAFT_NOTICE)}</strong>`);
  return `<div>${body}</div>`;
}

/**
 * Copies a draft as rich text (bold warning) with the plain text as fallback. Browsers without
 * rich clipboard support get the plain text, which still carries the full warning wording.
 */
export async function copyDraftText(text: string) {
  if (typeof ClipboardItem !== "undefined" && typeof navigator.clipboard.write === "function") {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/plain": new Blob([text], { type: "text/plain" }),
          "text/html": new Blob([draftHtml(text)], { type: "text/html" }),
        }),
      ]);
      return;
    } catch {
      // Some browsers refuse rich items; plain text below still carries the warning.
    }
  }
  await navigator.clipboard.writeText(text);
}
