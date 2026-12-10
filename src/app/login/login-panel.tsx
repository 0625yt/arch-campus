"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import s from "@/components/auth-shell.module.css";
import { SoftLoader } from "@/components/soft-loader";
import form from "@/components/tool-form.module.css";
import { friendlyAuthError } from "@/lib/auth-errors";
import { safeAuthRedirect } from "@/lib/auth-redirect";
import { getDesktopBridge } from "@/lib/desktop-bridge";
import { clearNativeWidget, getNativeShell } from "@/lib/native-shell";
import { getBrowserSupabase } from "@/lib/supabase/client";

/**
 * 로그인 패널 — 이메일+비밀번호 폼 + Google OAuth.
 *
 * 동작:
 *   1) 이메일+비밀번호 제출 → signInWithPassword → 성공 시 next 또는 /dashboard
 *   2) "구글로 로그인" → OAuth 흐름 (/auth/callback에서 마무리)
 *
 * 에러는 폼 안 inline 표시. 입력값은 유지 (실패 시 다시 안 적어도 됨).
 */
export function LoginPanel({ next, error }: { next?: string; error?: string }) {
  // Reaching the login page means no session: drop any widget data left from the last account.
  useEffect(() => {
    void clearNativeWidget();
  }, []);

  const router = useRouter();
  const targetPath = safeAuthRedirect(next);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState<"none" | "email" | "google">("none");
  const [formError, setFormError] = useState<string | null>(error ?? null);

  async function handleEmailLogin(e: FormEvent) {
    e.preventDefault();
    if (loading !== "none") return;
    setFormError(null);
    setLoading("email");
    const supabase = getBrowserSupabase();
    const { error: authError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (authError) {
      setFormError(friendlyAuthError(authError));
      setLoading("none");
      return;
    }
    // 세션 쿠키가 박힘 — middleware가 next로 보내거나, 직접 push.
    router.push(targetPath);
    router.refresh();
  }

  async function handleGoogleLogin() {
    if (loading !== "none") return;
    setFormError(null);
    setLoading("google");
    const supabase = getBrowserSupabase();
    const redirectTo = new URL("/auth/callback", window.location.origin);
    if (next) redirectTo.searchParams.set("next", targetPath);
    // The desktop and native mobile apps finish Google sign-in in the system browser (Google
    // blocks embedded WebViews), then the callback hands the code back via archcampus://.
    if (getDesktopBridge() || getNativeShell()) redirectTo.searchParams.set("desktop", "1");
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: redirectTo.toString() },
    });
    if (oauthError) {
      setFormError(friendlyAuthError(oauthError));
      setLoading("none");
    }
    // 성공이면 페이지가 Google로 떠나니까 loading 유지.
  }

  const busy = loading !== "none";

  return (
    <div>
      <form onSubmit={handleEmailLogin} className={s.form}>
        <label className="block">
          <span className="sr-only">이메일</span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="이메일"
            autoComplete="email"
            required
            disabled={busy}
            className={form.field}
          />
        </label>
        <label className="block">
          <span className="sr-only">비밀번호</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="비밀번호"
            autoComplete="current-password"
            required
            disabled={busy}
            className={form.field}
          />
        </label>

        <button type="submit" disabled={busy} className={s.submit}>
          {loading === "email" ? <Spinner /> : "로그인"}
        </button>
      </form>

      <p className={s.or}>또는</p>

      <button type="button" onClick={handleGoogleLogin} disabled={busy} className={s.other}>
        {loading === "google" ? (
          <Spinner />
        ) : (
          <>
            <GoogleIcon />
            구글로 계속하기
          </>
        )}
      </button>

      {formError && (
        <p role="alert" className={s.error}>
          {formError}
        </p>
      )}

      <div className={s.links}>
        <Link href="/login/forgot" className={s.link}>
          비밀번호를 잊으셨나요?
        </Link>
        <Link
          href={`/signup${next ? `?next=${encodeURIComponent(next)}` : ""}`}
          className={s.link}
          data-strong
        >
          회원가입
        </Link>
      </div>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <title>Google</title>
      <path
        fill="#4285F4"
        d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.258c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"
      />
      <path
        fill="#FBBC05"
        d="M3.964 10.707A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.707V4.96H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.04l3.007-2.333z"
      />
      <path
        fill="#EA4335"
        d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z"
      />
    </svg>
  );
}

function Spinner() {
  return <SoftLoader size={16} label="처리 중" />;
}
