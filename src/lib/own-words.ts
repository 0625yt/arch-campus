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

/**
 * Account sync id (UUID form, as the saved-drafts store expects) for the same draft. The
 * server scopes it by owner, so the id itself carries no owner.
 */
export function ownWordsSyncId(kind: string, content: unknown) {
  const text = `${kind}:${stableStringify(content)}`;
  const hex = [0x811c9dc5, 0x01000193, 0x5bd1e995, 0x27d4eb2d]
    .map((seed) => {
      let h = seed;
      for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
      return (h >>> 0).toString(16).padStart(8, "0");
    })
    .join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${((Number.parseInt(hex[16], 16) & 0x3) | 0x8).toString(16)}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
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
