import "server-only";
import { z } from "zod";
import { kstMonthWindow } from "@/lib/ai-budget";
import { getAdminSupabase } from "@/lib/supabase/admin";

const usage = z.object({
  calls: z.number(),
  input_tokens: z.number(),
  output_tokens: z.number(),
  cache_read_tokens: z.number(),
  cache_creation_tokens: z.number(),
  cost_usd: z.number(),
});
const result = z.object({
  total_accounts: z.number(),
  matching_accounts: z.number(),
  totals: usage.extend({ active_accounts: z.number() }),
  accounts: z.array(
    usage.extend({
      id: z.string(),
      email: z.string().nullable(),
      display_name: z.string().nullable(),
    }),
  ),
});

export async function listAdminAiUsage(options: {
  month: Date;
  query: string;
  offset: number;
  limit: number;
}) {
  const range = kstMonthWindow(options.month);
  const { data, error } = await getAdminSupabase().rpc("get_admin_ai_usage", {
    p_start: range.startsAt,
    p_end: range.resetsAt,
    p_query: options.query,
    p_offset: options.offset,
    p_limit: options.limit,
  });
  if (error) throw error;
  return result.parse(data);
}
