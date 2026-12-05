import "server-only";
import { getServerSupabase } from "@/lib/supabase/server";

export const adminSecuritySettings = "/dashboard/settings/security";

export async function hasAdminMfa(): Promise<boolean> {
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  return !error && data?.currentLevel === "aal2";
}

export function isAdminJsonRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  const url = new URL(request.url);
  const host = request.headers.get("host") ?? url.host;
  return (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ===
      "application/json" &&
    request.headers.get("sec-fetch-site") !== "cross-site" &&
    (!origin || origin === `${url.protocol}//${host}`)
  );
}
