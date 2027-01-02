"use client";

import { useState } from "react";
import plain from "@/components/plain.module.css";
import { clearNativeWidget } from "@/lib/native-shell";
import { clearAccountDataOnDevice } from "@/lib/offline/device";
import { studentMessage } from "@/lib/student-error";
import { getBrowserSupabase } from "@/lib/supabase/client";

/**
 * 모든 기기 로그아웃 강제 종료 — "내 다른 기기 모두 로그아웃".
 *
 * 한계: Supabase Auth는 클라이언트 SDK에서 세션 목록 listing을 제공하지 않는다.
 *   - 정밀 "기기별 강제 로그아웃" UI는 service-role admin API 라우트로 별도 sprint
 *   - 지금은 1Password Travel Mode 식 "모든 기기 한 번에 끊기" 한 버튼만
 *
 * scope='global': 현재 user의 모든 refresh token 폐기 → 다른 모든 기기 즉시 로그아웃 강제.
 * 현재 기기도 함께 로그아웃 → /login으로 이동.
 */
export function SessionsSection({ className }: { className?: string }) {
  const supabase = getBrowserSupabase();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  async function signOutEverywhere() {
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signOut({ scope: "global" });
    if (error) {
      setError(studentMessage(error, "로그아웃하지 못했어요. 잠시 후 다시 시도해 주세요."));
      setBusy(false);
      return;
    }
    await clearAccountDataOnDevice();
    await clearNativeWidget();
    window.location.href = "/login";
  }

  return (
    <section className={className}>
      <h2 className={plain.title}>모든 기기 로그아웃</h2>
      <p className={plain.lead}>
        공용 PC나 잃어버린 휴대폰처럼 의심 가는 기기가 있으면 한 번에 모두 끊을 수 있어요. 현재
        기기도 함께 로그아웃되니 다시 로그인해 주세요.
      </p>
      {!confirming && (
        <div className="mt-6">
          <button
            type="button"
            onClick={() => setConfirming(true)}
            disabled={busy}
            className={plain.danger}
          >
            모든 기기에서 로그아웃
          </button>
        </div>
      )}

      {confirming && (
        <div className={`${plain.box} mt-6`}>
          <p className="text-[15px] leading-[1.55] wght-450 text-[var(--color-apple-ink)]">
            다른 모든 기기에서 로그아웃됩니다. 본인 기기도 함께 끊겨서 다시 로그인해야 합니다.
          </p>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={signOutEverywhere}
              disabled={busy}
              className={plain.confirm}
            >
              {busy ? "처리 중…" : "모두 로그아웃"}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              disabled={busy}
              className={plain.button}
            >
              취소
            </button>
          </div>
        </div>
      )}
      {error && <p className={`${plain.alert} mt-3`}>{error}</p>}
    </section>
  );
}
