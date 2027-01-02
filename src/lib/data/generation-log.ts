import "server-only";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/types";

export type GenerationInsert = Database["public"]["Tables"]["generations"]["Insert"];

export interface GenerationLogResult {
  /** Id of the stored row: the full row, or the usage-only fallback when that was all that fit. */
  id: string | null;
  /** True when the full row (payload, material link, error text) was stored. */
  complete: boolean;
}

const RETRY_DELAY_MS = 400;

function nonNegativeInt(value: number | undefined): number {
  const n = Math.floor(Number(value) || 0);
  return n > 0 ? Math.min(n, 2_147_483_647) : 0;
}

function billable(row: GenerationInsert): boolean {
  return (
    (Number(row.cost_usd) || 0) > 0 ||
    nonNegativeInt(row.input_tokens) > 0 ||
    nonNegativeInt(row.output_tokens) > 0
  );
}

/**
 * The smallest row that still carries the cost. It drops what can make an insert fail: the
 * material link (deleted while the job ran), error text and the full payload. usage_only keeps
 * it out of the activity list.
 */
export function usageOnlyRow(row: GenerationInsert, keepPayloadKeys: readonly string[] = []) {
  const kept: Record<string, unknown> = {};
  for (const key of keepPayloadKeys) {
    const value = row.payload?.[key];
    if (value !== undefined) kept[key] = value;
  }
  const cost = Number(row.cost_usd);
  return {
    owner_id: row.owner_id,
    tool: row.tool,
    model_id: row.model_id || "unknown",
    model_provider:
      row.model_provider === "anthropic" || row.model_provider === "google"
        ? row.model_provider
        : null,
    status: row.status ?? "ok",
    input_tokens: nonNegativeInt(row.input_tokens),
    output_tokens: nonNegativeInt(row.output_tokens),
    cache_read_tokens: nonNegativeInt(row.cache_read_tokens),
    cache_creation_tokens: nonNegativeInt(row.cache_creation_tokens),
    cost_usd: Number.isFinite(cost) && cost > 0 ? Math.min(cost, 9_999) : 0,
    payload: { ...kept, usage_only: true, log_fallback: true },
    ...(row.created_at ? { created_at: row.created_at } : {}),
  } satisfies GenerationInsert;
}

async function insertRow(row: GenerationInsert): Promise<string | null> {
  const { data, error } = await getAdminSupabase()
    .from("generations")
    .insert(row)
    .select("id")
    .single();
  return error || !data ? null : data.id;
}

/**
 * Writes one AI call to the append-only cost ledger. The monthly budget and transcription
 * minutes are summed from these rows, so a failed write must not drop the cost: when the full
 * row fails, a usage-only row is written (and retried once after a short wait).
 * Logs fixed text only, since a Postgres error can echo row values.
 */
export async function logGenerationUsage(
  row: GenerationInsert,
  options: {
    /** Payload keys the fallback row must keep (e.g. billedSeconds for transcription minutes). */
    keepPayloadKeys?: readonly string[];
  } = {},
): Promise<GenerationLogResult> {
  const fullId = await insertRow(row);
  if (fullId) return { id: fullId, complete: true };

  if (!billable(row)) {
    console.error("[generations] log failed");
    return { id: null, complete: false };
  }
  const fallback = usageOnlyRow(row, options.keepPayloadKeys);
  const firstId = await insertRow(fallback);
  if (firstId) {
    console.error("[generations] log failed; usage-only row saved");
    return { id: firstId, complete: false };
  }
  await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
  const retryId = await insertRow(fallback);
  if (retryId) {
    console.error("[generations] log failed; usage-only row saved on retry");
    return { id: retryId, complete: false };
  }
  console.error("[generations] log and usage-only fallback failed");
  return { id: null, complete: false };
}
