"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import s from "@/components/auth-shell.module.css";
import { SoftLoader } from "@/components/soft-loader";
import form from "@/components/tool-form.module.css";
import { friendlyAuthError } from "@/lib/auth-errors";
import { getBrowserSupabase } from "@/lib/supabase/client";

export function ForgotPanel() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (status === "sending") return;
    setErrorMsg(null);
    setStatus("sending");
    const supabase = getBrowserSupabase();
    const redirectTo = new URL("/auth/reset", window.location.origin).toString();
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo,
    });
    if (error) {
      setErrorMsg(friendlyAuthError(error));
      setStatus("idle");
      return;
    }
    setStatus("sent");
  }

  if (status === "sent") {
    return (
      <div className={`${s.form} text-center`} role="status">
        <p className="text-[17px] wght-620">링크를 보냈어요</p>
        <p className={s.note}>메일함을 확인해 새 비밀번호를 만들어 주세요.</p>
        <Link href="/login" className={s.link} data-strong>
          로그인 화면으로
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className={s.form}>
      <label className="block">
        <span className="sr-only">이메일</span>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="이메일"
          autoComplete="email"
          required
          disabled={status === "sending"}
          className={form.field}
        />
      </label>

      <button type="submit" disabled={status === "sending"} className={s.submit}>
        {status === "sending" ? <SoftLoader size={16} /> : "재설정 링크 보내기"}
      </button>

      {errorMsg && (
        <p role="alert" className={s.error}>
          {errorMsg}
        </p>
      )}

      <div className={s.links}>
        <Link href="/login" className={s.link}>
          돌아가기
        </Link>
      </div>
    </form>
  );
}
