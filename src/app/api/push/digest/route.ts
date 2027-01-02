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
const DEFAULT_REVIEW_HOUR = 21;

// Either the morning line or the evening review nudge; each PUT changes one of them.
const DigestBody = z.union([
  z.object({ enabled: z.boolean(), hour: z.number().int().min(6).max(11) }).strict(),
  z.object({ reviewEnabled: z.boolean(), reviewHour: z.number().int().min(17).max(23) }).strict(),
]);

/** 0074 adds the evening nudge; before it the morning line still works. */
const missingReviewColumns = (error: { code?: string; message?: string }) =>
  error.code === "42703" || error.code === "PGRST204";

/** The signed-in student's morning line setting. `available: false` until 0059 is applied. */
export async function GET() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) return reply({ ok: false, error: "로그인이 필요해요." }, 401);
  const admin = getAdminSupabase();
  const full = await admin
    .from("daily_digest_settings")
    .select("enabled, send_hour, review_enabled, review_hour")
    .eq("owner_id", ownerId)
    .maybeSingle();
  const reviewAvailable = !(full.error && missingReviewColumns(full.error));
  const { data, error } = reviewAvailable
    ? full
    : await admin
        .from("daily_digest_settings")
        .select("enabled, send_hour")
        .eq("owner_id", ownerId)
        .maybeSingle();
  const off = { reviewAvailable: false, reviewEnabled: false, reviewHour: DEFAULT_REVIEW_HOUR };
  if (error) {
    if (isMissingDigestSchema(error))
      return reply({ ok: true, available: false, enabled: false, hour: DEFAULT_HOUR, ...off });
    return reply({ ok: false, error: "아침 알림 설정을 불러오지 못했어요." }, 503);
  }
  const row = data as {
    enabled?: boolean;
    send_hour?: number;
    review_enabled?: boolean;
    review_hour?: number;
  } | null;
  return reply({
    ok: true,
    available: true,
    enabled: row?.enabled ?? false,
    hour: row?.send_hour ?? DEFAULT_HOUR,
    reviewAvailable,
    reviewEnabled: reviewAvailable ? (row?.review_enabled ?? false) : false,
    reviewHour: row?.review_hour ?? DEFAULT_REVIEW_HOUR,
  });
}

export async function PUT(request: Request) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) return reply({ ok: false, error: "로그인이 필요해요." }, 401);
  const parsed = DigestBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply({ ok: false, error: "알림 시각을 확인해 주세요." }, 400);
  const blocked = await guardRateLimit("api", ownerId);
  if (blocked) return blocked;
  const body = parsed.data;
  // Only the columns of the one setting change; the other keeps its stored value.
  const columns =
    "reviewEnabled" in body
      ? { review_enabled: body.reviewEnabled, review_hour: body.reviewHour }
      : { enabled: body.enabled, send_hour: body.hour };
  const { error } = await getAdminSupabase()
    .from("daily_digest_settings")
    .upsert(
      { owner_id: ownerId, ...columns, updated_at: new Date().toISOString() },
      { onConflict: "owner_id" },
    );
  if (error) {
    if (isMissingDigestSchema(error) || missingReviewColumns(error))
      return reply({ ok: false, error: "알림을 준비 중이에요." }, 503);
    return reply({ ok: false, error: "알림 설정을 저장하지 못했어요." }, 503);
  }
  return reply({ ok: true, ...body });
}
