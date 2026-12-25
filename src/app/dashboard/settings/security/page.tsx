import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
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
        <Link
          href="/dashboard/settings"
          className="inline-flex min-h-11 items-center gap-1 text-[16px] wght-500 text-sub"
        >
          <ChevronLeft aria-hidden size={19} className="-ml-1.5" />
          설정
        </Link>
        <h1 className="text-[34px] leading-[1.15] tracking-[-0.045em] wght-700 text-fg sm:text-[44px]">
          보안
        </h1>
      </header>

      <MfaSection className="mt-8" />
      <SessionsSection className="mt-14" />
      {userEmail && <AccountSection className="mt-14" userEmail={userEmail} userId={ownerId} />}
    </div>
  );
}
