"use client";

import { useState } from "react";
import plain from "@/components/plain.module.css";
import form from "@/components/tool-form.module.css";
import { clientErrorMessage } from "@/lib/client-error";
import { clearNativeWidget } from "@/lib/native-shell";
import { clearAllAccountDataOnDevice } from "@/lib/offline/device";
import { getBrowserSupabase } from "@/lib/supabase/client";

/**
 * 계정 영구 삭제 — GDPR/PIPA 권리.
 *
 * 흐름:
 *   1. 1단계 confirm 인라인 패널 → 사용자 이메일 input으로 "정말 삭제" 확인
 *   2. DELETE /api/account 호출 (service-role로 모든 데이터·storage·auth.user cascade)
 *   3. 200이면 supabase.signOut + /login redirect
 *
 * 비가역. 30일 grace 없음 — 즉시 cascade.
 */
export function AccountSection({
  className,
  userEmail,
  userId,
}: {
  className?: string;
  userEmail: string;
  userId: string;
}) {
  const supabase = getBrowserSupabase();
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canDelete = typed.trim().toLowerCase() === userEmail.trim().toLowerCase();

  async function performDelete() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/account", {
        method: "DELETE",
        // The server refuses if the session now belongs to another account (tab switch).
        headers: { "x-expected-user-id": userId },
      });
      const body = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !body.ok) {
        throw new Error(body.error ?? "계정 삭제에 실패했어요");
      }
      // 세션 종료 후 redirect
      await supabase.auth.signOut();
      // The account is gone: nothing of it, its own drafts included, stays on this device.
      await clearAllAccountDataOnDevice(userId);
      await clearNativeWidget();
      window.location.href = "/login";
    } catch (e) {
      setError(clientErrorMessage(e, "연결이 잠깐 끊겼어요. 다시 시도해 주세요."));
      setBusy(false);
    }
  }

  return (
    <section className={className}>
      <h2 className={plain.title}>계정 삭제</h2>
      <p className={plain.lead}>
        지금까지 올린 자료, 강의, 일정, 퀴즈 풀이 기록이 즉시 모두 사라져요. 되돌릴 수 없어요.
      </p>

      {!confirming && (
        <div className="mt-6">
          <button type="button" onClick={() => setConfirming(true)} className={plain.danger}>
            계정 영구 삭제
          </button>
        </div>
      )}

      {confirming && (
        <div className={`${plain.box} mt-6`}>
          <p className="text-[15px] leading-[1.55] wght-560 text-[var(--color-apple-ink)]">
            확인을 위해 본인 이메일을 그대로 입력해 주세요.
          </p>
          <p className="mt-1 text-[14px] wght-450 text-[var(--color-apple-muted)]">{userEmail}</p>
          <input
            type="email"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder={userEmail}
            autoComplete="off"
            className={`${form.field} mt-3 w-full`}
          />
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={performDelete}
              disabled={!canDelete || busy}
              className={plain.confirm}
            >
              {busy ? "삭제 중…" : "영구 삭제"}
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirming(false);
                setTyped("");
                setError(null);
              }}
              disabled={busy}
              className={plain.button}
            >
              취소
            </button>
          </div>
        </div>
      )}

      {error && <p className={`${plain.alert} mt-4`}>{error}</p>}
    </section>
  );
}
