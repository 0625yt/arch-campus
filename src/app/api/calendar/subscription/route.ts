import { hashCalendarToken, newCalendarToken } from "@/lib/data/calendar-export";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getCurrentUser } from "@/lib/supabase/server";

export const runtime = "nodejs";

function reply(body: Record<string, unknown>, status = 200) {
  return Response.json(body, { status, headers: { "cache-control": "private, no-store" } });
}

export async function GET() {
  const user = await getCurrentUser().catch(() => null);
  if (!user) return reply({ error: "로그인이 필요해요." }, 401);
  const { data, error } = await getAdminSupabase()
    .from("calendar_subscriptions")
    .select("issued_at")
    .eq("owner_id", user.id)
    .maybeSingle();
  if (error) return reply({ error: "구독 정보를 불러오지 못했어요." }, 503);
  return reply({ issuedAt: data?.issued_at ?? null });
}

export async function POST(request: Request) {
  const user = await getCurrentUser().catch(() => null);
  if (!user) return reply({ error: "로그인이 필요해요." }, 401);
  if (request.headers.get("content-type") !== "application/json") {
    return reply({ error: "요청 형식이 올바르지 않아요." }, 415);
  }
  // A fresh issue cannot silently replace an active subscription.
  const replacing = request.headers.get("if-match");
  const token = newCalendarToken();
  const values = { token_hash: hashCalendarToken(token), issued_at: new Date().toISOString() };
  const table = getAdminSupabase().from("calendar_subscriptions");
  const { data, error } = replacing
    ? await table
        .update(values)
        .eq("owner_id", user.id)
        .eq("issued_at", replacing)
        .select("issued_at")
        .maybeSingle()
    : await table
        .insert({ owner_id: user.id, ...values })
        .select("issued_at")
        .single();
  if (error?.code === "23505" || (!error && !data)) {
    return reply({ error: "구독 상태가 바뀌었어요. 다시 열어 확인해 주세요." }, 409);
  }
  if (error) return reply({ error: "구독 주소를 발급하지 못했어요." }, 503);
  return reply({ path: `/api/calendar/feed/${token}.ics`, issuedAt: data?.issued_at }, 201);
}

export async function DELETE() {
  const user = await getCurrentUser().catch(() => null);
  if (!user) return reply({ error: "로그인이 필요해요." }, 401);
  const { error } = await getAdminSupabase()
    .from("calendar_subscriptions")
    .delete()
    .eq("owner_id", user.id);
  if (error) return reply({ error: "구독을 해제하지 못했어요." }, 503);
  return reply({ issuedAt: null });
}
