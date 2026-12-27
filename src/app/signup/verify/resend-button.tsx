"use client";

import { useState } from "react";
import s from "@/components/auth-shell.module.css";
import { friendlyAuthError } from "@/lib/auth-errors";
import { safeAuthRedirect } from "@/lib/auth-redirect";
import { getBrowserSupabase } from "@/lib/supabase/client";

/**
 * 인증 메일 재전송 버튼 — 60초 쿨다운.
 * Supabase가 자체적으로 rate limit을 걸기 때문에 클라이언트도 가드.
 */
export function ResendButton({ email, next }: { email: string; next?: string }) {
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  async function handleResend() {
    if (status === "sending" || cooldown > 0) return;
    if (!email) {
      setStatus("error");
      setMessage("이메일 정보가 없어요. 회원가입을 다시 시작해 주세요.");
      return;
    }
    setStatus("sending");
    setMessage(null);
    const supabase = getBrowserSupabase();
    const emailRedirectTo = new URL("/auth/callback", window.location.origin);
    if (next) emailRedirectTo.searchParams.set("next", safeAuthRedirect(next));
    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: emailRedirectTo.toString() },
    });
    if (error) {
      setStatus("error");
      setMessage(friendlyAuthError(error));
      return;
    }
    setStatus("sent");
    setMessage("메일을 다시 보냈어요.");
    setCooldown(60);
    const interval = setInterval(() => {
      setCooldown((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }

  const disabled = status === "sending" || cooldown > 0;

  return (
    <div className="grid gap-2">
      <button
        type="button"
        onClick={handleResend}
        disabled={disabled || !email}
        className={s.other}
      >
        {cooldown > 0
          ? `${cooldown}초 후 다시 보낼 수 있어요`
          : status === "sending"
            ? "보내는 중…"
            : "메일 다시 보내기"}
      </button>
      {message && (
        <p
          className={`text-center text-[14px] ${
            status === "error" ? "text-[var(--color-urgent-strong)]" : "text-sub"
          }`}
        >
          {message}
        </p>
      )}
    </div>
  );
}
