import { createHash } from "node:crypto";
import { Tiktoken } from "js-tiktoken/lite";
import o200kBase from "js-tiktoken/ranks/o200k_base";
import { LRUCache } from "lru-cache";

/** Local BPE estimate, NOT an exact Anthropic/Gemini billing count. */
let encoder: Tiktoken | undefined;
// Only hashes and counts are retained, never private prompts or document text.
const counts = new LRUCache<string, number>({ max: 512, ttl: 60 * 60 * 1000 });

export function countTokens(text: string): number {
  if (!text) return 0;
  const key = createHash("sha256").update(text).digest("hex");
  const cached = counts.get(key);
  if (cached !== undefined) return cached;
  encoder ??= new Tiktoken(o200kBase);
  // BPE merging on a giant repeated word is quadratic in pure JS. Encode small,
  // Unicode-safe windows and memoize them as well as the complete input.
  // Boundary tokens can differ from full-text BPE; this remains a local estimate.
  let count = 0;
  if (text.length <= 256) {
    // Treat special-token spellings in uploaded documents as ordinary data.
    count = encoder.encode(text, [], []).length;
  } else {
    for (let offset = 0; offset < text.length; ) {
      let end = Math.min(offset + 256, text.length);
      if (end < text.length && /[\uD800-\uDBFF]/u.test(text[end - 1])) end--;
      count += countTokens(text.slice(offset, end));
      offset = end;
    }
  }
  counts.set(key, count);
  return count;
}

/** Compatibility for callers that previously initialized the WASM encoder asynchronously. */
export async function countTokensAsync(text: string): Promise<number> {
  return countTokens(text);
}

export interface TokenBreakdown {
  rule: number;
  dynamic: number;
  user: number;
  total: number;
  cacheableShare: number;
}

export function breakdown(parts: { rule: string; dynamic: string; user: string }): TokenBreakdown {
  const rule = countTokens(parts.rule);
  const dynamic = countTokens(parts.dynamic);
  const user = countTokens(parts.user);
  const total = rule + dynamic + user;
  return {
    rule,
    dynamic,
    user,
    total,
    cacheableShare: total === 0 ? 0 : rule / total,
  };
}

export interface BudgetCheck {
  ok: boolean;
  total: number;
  budget: number;
  message?: string;
}

export function checkBudget(text: string, budget: number): BudgetCheck {
  const total = countTokens(text);
  return {
    ok: total <= budget,
    total,
    budget,
    message: total > budget ? `토큰 ${total} > 예산 ${budget} — 단축 필요` : undefined,
  };
}
