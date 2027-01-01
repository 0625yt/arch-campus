import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";
import s from "@/components/auth-shell.module.css";
import { ResendButton } from "./resend-button";

export const dynamic = "force-dynamic";

/**
 * "메일 확인해주세요" 화면 — Supabase가 이메일 confirmation 켜져있을 때.
 *
 * 사용자가 메일함의 링크를 누르면 /auth/callback?code=...&type=signup 으로 돌아옴.
 * 거기서 session 만들고 onboarding/dashboard로 분기.
 */
export default async function VerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string; next?: string }>;
}) {
  const { email, next } = await searchParams;
  const masked = email ? maskEmail(email) : "방금 적은 이메일";

  return (
    <AuthShell
      tower
      title="메일함을 열어 주세요"
      lead={
        <>
          <span>
            <b>{masked}</b>로 가입 확인 링크를 보냈어요.
          </span>
          <span>메일이 안 보이면 스팸함도 확인해 주세요.</span>
        </>
      }
    >
      <div className={s.form}>
        <ResendButton email={email ?? ""} next={next} />
        <Link href="/login" className={s.link}>
          로그인 화면으로
        </Link>
      </div>
    </AuthShell>
  );
}

function maskEmail(raw: string): string {
  const at = raw.indexOf("@");
  if (at < 0) return raw;
  const local = raw.slice(0, at);
  const domain = raw.slice(at);
  if (local.length <= 2) return raw;
  return `${local[0]}${"*".repeat(Math.min(local.length - 2, 4))}${local[local.length - 1]}${domain}`;
}
