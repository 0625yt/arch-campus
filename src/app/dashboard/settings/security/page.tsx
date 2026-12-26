import { redirect } from "next/navigation";
import { BackLink, PageHeader } from "@/components/page-header";
import { tryGetOwnerId } from "@/lib/auth";
import { getServerSupabase } from "@/lib/supabase/server";
import { AccountSection } from "./account-section";
import { MfaSection } from "./mfa-section";
import { SessionsSection } from "./sessions-section";

/** TOTP enrollment, global sign-out, and account deletion. Per-device sessions are not implemented. */
export const dynamic = "force-dynamic";

export default async function SecuritySettingsPage() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");

  const supabase = await getServerSupabase();
  const { data: userData } = await supabase.auth.getUser();
  const userEmail = userData.user?.email ?? "";

  return (
    <div className="mx-auto w-full max-w-[820px] px-5 pb-32 pt-4 sm:px-10 sm:pt-10">
      <header>
        <BackLink href="/dashboard/settings" label="설정" className="mb-3" />
        <PageHeader title="보안" />
      </header>

      <MfaSection className="mt-8" />
      <SessionsSection className="mt-14" />
      {userEmail && <AccountSection className="mt-14" userEmail={userEmail} userId={ownerId} />}
    </div>
  );
}
