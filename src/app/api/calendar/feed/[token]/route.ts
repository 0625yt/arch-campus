import { CALENDAR_HEADERS, exportCalendar, hashCalendarToken } from "@/lib/data/calendar-export";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token: filename } = await params;
  const token = /^([A-Za-z0-9_-]{43})\.ics$/.exec(filename)?.[1];
  const headers = { "cache-control": "private, no-store", "x-robots-tag": "noindex, nofollow" };
  if (!token) return new Response(null, { status: 404, headers });

  try {
    const { data, error } = await getAdminSupabase()
      .from("calendar_subscriptions")
      .select("owner_id")
      .eq("token_hash", hashCalendarToken(token))
      .maybeSingle();
    if (error) throw error;
    if (!data) return new Response(null, { status: 404, headers });
    return new Response(await exportCalendar(data.owner_id, true), { headers: CALENDAR_HEADERS });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
