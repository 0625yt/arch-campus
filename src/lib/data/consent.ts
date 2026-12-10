import "server-only";
import { CONSENT_VERSION } from "@/lib/legal";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getCurrentUser } from "@/lib/supabase/server";

/** null when the lookup failed (e.g. the table is not migrated yet). */
export async function hasCurrentConsent(ownerId: string): Promise<boolean | null> {
  const { data, error } = await getAdminSupabase()
    .from("user_consents")
    .select("consent_version")
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (error) {
    console.error("[consent] lookup failed", { error: error.message });
    return null;
  }
  return data?.consent_version === CONSENT_VERSION;
}

export async function recordConsent(ownerId: string): Promise<void> {
  const { error } = await getAdminSupabase().from("user_consents").upsert({
    owner_id: ownerId,
    consent_version: CONSENT_VERSION,
    terms_agreed: true,
    privacy_agreed: true,
    age_14_or_older: true,
    agreed_at: new Date().toISOString(),
  });
  if (error) throw new Error("동의 기록을 저장하지 못했어요.");
}

/**
 * Email sign-up stores the agreement in user metadata (the checkboxes on /signup),
 * so the first visit records it without asking again. Everyone else is sent to /consent.
 */
export async function ensureConsent(ownerId: string): Promise<"ok" | "required"> {
  const current = await hasCurrentConsent(ownerId);
  // A failed lookup must not lock every user out of the app; it is logged above.
  if (current !== false) return "ok";
  const user = await getCurrentUser();
  const meta = (user?.id === ownerId ? user.user_metadata : null) as Record<string, unknown> | null;
  if (
    meta?.consent_version === CONSENT_VERSION &&
    meta.terms_agreed === true &&
    meta.privacy_agreed === true &&
    meta.age_14_or_older === true
  ) {
    try {
      await recordConsent(ownerId);
    } catch (e) {
      console.error("[consent] auto-record failed", e);
    }
    return "ok";
  }
  return "required";
}
