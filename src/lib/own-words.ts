/**
 * Local storage key for a student's own rewrite of one AI draft. The key is derived from the
 * draft content, so the same result opened from the wizard, a saved conversation job, or the
 * history page restores the same rewrite. Scoped to the owner so another account in the same
 * browser never sees it.
 */
export function ownWordsStorageKey(ownerId: string, kind: string, content: unknown) {
  return `arch-campus:own-words:v1:${ownerId}:${kind}:${contentHash(content)}`;
}

/** Key order does not matter: database JSON may come back with its keys reordered. */
function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** Two independent 32-bit FNV-1a passes: enough to tell one owner's drafts apart. */
export function contentHash(content: unknown) {
  const text = stableStringify(content);
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 0x01000193);
    b = Math.imul(b ^ code, 0x01000193) ^ (b >>> 15);
  }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}
