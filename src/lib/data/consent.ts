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
    .eq("consent_version", CONSENT_VERSION)
    .maybeSingle();
  if (error) {
    console.error("[consent] lookup failed", { error: error.message });
    return null;
  }
  return data !== null;
}

/** One row per (user, version). A repeat submission keeps the first agreement time. */
export async function recordConsent(ownerId: string): Promise<void> {
  const { error } = await getAdminSupabase().from("user_consents").upsert(
    {
      owner_id: ownerId,
      consent_version: CONSENT_VERSION,
      terms_agreed: true,
      privacy_agreed: true,
      age_14_or_older: true,
      agreed_at: new Date().toISOString(),
    },
    { onConflict: "owner_id,consent_version", ignoreDuplicates: true },
  );
  if (error) throw new Error("동의 기록을 저장하지 못했어요.");
}

/**
 * Email sign-up stores the ticked boxes in the user's own metadata (the checkboxes on /signup),
 * so the first visit records that same self-declaration without asking again.
 * Everyone else, and any failed lookup or save, is sent to /consent (fail closed).
 */
export async function ensureConsent(ownerId: string): Promise<"ok" | "required"> {
  const current = await hasCurrentConsent(ownerId);
  if (current === true) return "ok";
  if (current === null) return "required";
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
      return "ok";
    } catch (e) {
      console.error("[consent] auto-record failed", e);
    }
  }
  return "required";
}

/** API gate: true only when the current version is on record. Production only. */
export async function apiConsentMissing(ownerId: string): Promise<boolean> {
  if (process.env.NODE_ENV !== "production") return false;
  return (await ensureConsent(ownerId)) !== "ok";
}
