"use client";

import { useState } from "react";
import { AccountSection } from "@/app/dashboard/settings/security/account-section";
import { clearNativeWidget } from "@/lib/native-shell";
import { getBrowserSupabase } from "@/lib/supabase/client";

/** Declining must be possible: sign out, or delete the account without agreeing first. */
export function ConsentExit({ userEmail, userId }: { userEmail: string | null; userId: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signOut() {
    setBusy(true);
    setError(null);
    const { error: signOutError } = await getBrowserSupabase()
      .auth.signOut()
      .catch(() => ({ error: new Error("offline") }));
    if (signOutError) {
      // Going to /login while still signed in would loop back here.
      setError("로그아웃하지 못했어요. 잠시 후 다시 시도해 주세요.");
      setBusy(false);
      return;
    }
    await clearNativeWidget();
    window.location.href = "/login";
  }

  return (
    <div className="mt-8 text-[13px] wght-450 text-[var(--color-apple-muted)]">
      <p>동의하지 않으면 서비스를 쓸 수 없어요. 로그아웃하거나 계정을 지울 수 있어요.</p>
      <button
        type="button"
        onClick={signOut}
        disabled={busy}
        className="mt-3 min-h-11 text-[14px] wght-560 text-[var(--color-apple-action)] underline-offset-2 hover:underline disabled:opacity-40"
      >
        동의하지 않고 로그아웃
      </button>
      {error ? (
        <p role="alert" className="mt-2 text-[13px] text-[var(--color-apple-danger,#d70015)]">
          {error}
        </p>
      ) : null}
      {userEmail ? <AccountSection className="mt-6" userEmail={userEmail} userId={userId} /> : null}
    </div>
  );
}
