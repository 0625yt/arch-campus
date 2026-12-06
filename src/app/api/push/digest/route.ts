import { NextResponse } from "next/server";
import { z } from "zod";
import { tryGetOwnerId } from "@/lib/auth";
import { guardRateLimit } from "@/lib/ratelimit";
import { isMissingDigestSchema } from "@/lib/services/daily-digest";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers });
const DEFAULT_HOUR = 8;

const DigestBody = z
  .object({ enabled: z.boolean(), hour: z.number().int().min(6).max(11) })
  .strict();

/** The signed-in student's morning line setting. `available: false` until 0059 is applied. */
export async function GET() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) return reply({ ok: false, error: "로그인이 필요해요." }, 401);
  const { data, error } = await getAdminSupabase()
    .from("daily_digest_settings")
    .select("enabled, send_hour")
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (error) {
    if (isMissingDigestSchema(error))
      return reply({ ok: true, available: false, enabled: false, hour: DEFAULT_HOUR });
    return reply({ ok: false, error: "아침 알림 설정을 불러오지 못했어요." }, 503);
  }
  return reply({
    ok: true,
    available: true,
    enabled: data?.enabled ?? false,
    hour: data?.send_hour ?? DEFAULT_HOUR,
  });
}

export async function PUT(request: Request) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) return reply({ ok: false, error: "로그인이 필요해요." }, 401);
  const parsed = DigestBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply({ ok: false, error: "알림 시각을 확인해 주세요." }, 400);
  const blocked = await guardRateLimit("api", ownerId);
  if (blocked) return blocked;
  const { error } = await getAdminSupabase().from("daily_digest_settings").upsert(
    {
      owner_id: ownerId,
      enabled: parsed.data.enabled,
      send_hour: parsed.data.hour,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "owner_id" },
  );
  if (error) {
    if (isMissingDigestSchema(error))
      return reply({ ok: false, error: "아침 알림을 준비 중이에요." }, 503);
    return reply({ ok: false, error: "아침 알림 설정을 저장하지 못했어요." }, 503);
  }
  return reply({ ok: true, enabled: parsed.data.enabled, hour: parsed.data.hour });
}
