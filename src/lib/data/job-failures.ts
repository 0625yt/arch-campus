import "server-only";
import { getAdminSupabase } from "@/lib/supabase/admin";

export interface JobFailureRate {
  tool: string;
  finished: number;
  failed: number;
  retried: number;
}

/** PostgREST answers at most this many rows, so longer months are read page by page. */
const PAGE = 1000;

/** Jobs that ended in the last `days`, per tool, worst first. Cancelled jobs are not failures. */
export async function listJobFailureRates(days = 30): Promise<JobFailureRate[]> {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const rates = new Map<string, JobFailureRate>();
  for (let page = 0; ; page++) {
    const { data, error } = await getAdminSupabase()
      .from("jobs")
      .select("tool, status, retry_count")
      .in("status", ["done", "error"])
      .gte("finished_at", since)
      // Oldest first: a job that ends while this reads lands on the last page.
      .order("finished_at")
      .order("id")
      .range(page * PAGE, (page + 1) * PAGE - 1);
    if (error) throw new Error("job failure rates read failed", { cause: error });
    for (const row of data ?? []) {
      const rate = rates.get(row.tool) ?? { tool: row.tool, finished: 0, failed: 0, retried: 0 };
      rate.finished += 1;
      if (row.status === "error") rate.failed += 1;
      if (row.retry_count > 0) rate.retried += 1;
      rates.set(row.tool, rate);
    }
    if ((data ?? []).length < PAGE) break;
  }
  return [...rates.values()].sort((a, b) => b.failed / b.finished - a.failed / a.finished);
}
