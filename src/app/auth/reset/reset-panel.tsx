"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import s from "@/components/auth-shell.module.css";
import { SoftLoader } from "@/components/soft-loader";
import form from "@/components/tool-form.module.css";
import { friendlyAuthError } from "@/lib/auth-errors";
import { getBrowserSupabase } from "@/lib/supabase/client";

/**
 * 새 비밀번호 입력. Supabase가 메일 링크 처리 후 session을 만들어 두기 때문에
 * updateUser({ password })만 호출하면 완료.
 *
 * 세션이 없으면 (메일 링크가 만료/잘못된 상태) 안내 후 forgot로.
 */
export function ResetPanel() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sessionReady, setSessionReady] = useState<"checking" | "ok" | "missing">("checking");

  useEffect(() => {
    const supabase = getBrowserSupabase();
    supabase.auth.getSession().then(({ data }) => {
      setSessionReady(data.session ? "ok" : "missing");
    });
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (loading) return;
    setErrorMsg(null);

    if (password.length < 8) {
      setErrorMsg("비밀번호는 8자 이상으로 만들어 주세요.");
      return;
    }
    if (password !== confirm) {
      setErrorMsg("비밀번호 확인이 일치하지 않아요.");
      return;
    }

    setLoading(true);
    const supabase = getBrowserSupabase();
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setErrorMsg(friendlyAuthError(error));
      setLoading(false);
      return;
    }
    router.push("/dashboard");
    router.refresh();
  }

  if (sessionReady === "checking") {
    return (
      <div className="mt-10 flex justify-center">
        <SoftLoader size={20} className="text-[var(--color-apple-ink)]" />
      </div>
    );
  }

  if (sessionReady === "missing") {
    return (
      <div className="mt-10">
        <p className={s.error}>
          링크가 만료됐거나 잘못된 링크예요.
          <br />
          비밀번호 재설정을 다시 요청해 주세요.
        </p>
        <a href="/login/forgot" className={s.submit}>
          재설정 다시 요청하기
        </a>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className={s.form}>
      <label className="block">
        <span className="sr-only">새 비밀번호</span>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="새 비밀번호 (8자 이상)"
          autoComplete="new-password"
          required
          minLength={8}
          disabled={loading}
          className={form.field}
        />
      </label>
      <label className="block">
        <span className="sr-only">비밀번호 확인</span>
        <input
          type="password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          placeholder="비밀번호 확인"
          autoComplete="new-password"
          required
          minLength={8}
          disabled={loading}
          className={form.field}
        />
      </label>

      <button type="submit" disabled={loading} className={s.submit}>
        {loading ? <SoftLoader size={16} /> : "비밀번호 바꾸고 들어가기"}
      </button>

      {errorMsg && (
        <p role="alert" className={s.error}>
          {errorMsg}
        </p>
      )}
    </form>
  );
}
