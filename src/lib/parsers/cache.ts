import { createHash } from "node:crypto";
import { LRUCache } from "lru-cache";
import { assertDocumentContent } from "./content";
import type { ParsedDocument } from "./types";

/** Bump on OCR prompt/extraction changes. Cache is memory-only, never cross-owner. */
export const EXTRACTION_CACHE_VERSION = "ocr-v1";
const completed = new LRUCache<string, ParsedDocument>({
  max: 64,
  maxSize: 32 * 1024 * 1024,
  ttl: 60 * 60 * 1000,
  sizeCalculation: (value) => Buffer.byteLength(JSON.stringify(value)),
});
const inFlight = new Map<string, Promise<ParsedDocument>>();

export function extractionCacheKey(input: {
  ownerId: string;
  bytes: Uint8Array;
  parser: string;
  mimeType: string;
  modelId: string;
  ocrMode: string;
}): string {
  const digest = createHash("sha256")
    .update(
      JSON.stringify({
        version: EXTRACTION_CACHE_VERSION,
        ownerId: input.ownerId,
        digest: createHash("sha256").update(input.bytes).digest("hex"),
        parser: input.parser,
        mimeType: input.mimeType,
        modelId: input.modelId,
        ocrMode: input.ocrMode,
      }),
    )
    .digest("hex");
  return `${input.ownerId}:${digest}`;
}

/** Coalesce identical concurrent extraction; only complete, warning-free results survive. */
export async function reuseExtraction(
  key: string,
  load: () => Promise<ParsedDocument>,
): Promise<ParsedDocument> {
  const hit = completed.get(key);
  if (hit) return structuredClone(hit);
  const pending = inFlight.get(key);
  if (pending) return structuredClone(await pending);
  let work!: Promise<ParsedDocument>;
  work = (async () => {
    const parsed = await load();
    assertDocumentContent(parsed);
    if (parsed.warnings.length === 0 && inFlight.get(key) === work)
      completed.set(key, structuredClone(parsed));
    return parsed;
  })();
  // A storm of distinct uploads must not create an unbounded map.
  if (inFlight.size < 64) inFlight.set(key, work);
  try {
    return structuredClone(await work);
  } finally {
    if (inFlight.get(key) === work) inFlight.delete(key);
  }
}

/** Deletion invalidates this owner's cached text, including still-running cache fills. */
export function forgetExtractions(ownerId: string): void {
  for (const key of completed.keys()) if (key.startsWith(`${ownerId}:`)) completed.delete(key);
  for (const key of inFlight.keys()) if (key.startsWith(`${ownerId}:`)) inFlight.delete(key);
}
