import { redirect } from "next/navigation";
import { getOwnerId } from "@/lib/auth";
import { hasCurrentConsent } from "@/lib/data/consent";
import { getCurrentUser } from "@/lib/supabase/server";
import { ConsentExit } from "./consent-exit";
import { ConsentForm } from "./consent-form";

export const dynamic = "force-dynamic";

export default async function ConsentPage() {
  let ownerId: string;
  try {
    ownerId = await getOwnerId();
  } catch {
    redirect("/login");
  }
  if ((await hasCurrentConsent(ownerId)) === true) redirect("/dashboard");
  const user = await getCurrentUser().catch(() => null);
  const email = user?.id === ownerId ? (user.email ?? null) : null;

  return (
    <main className="auth-light min-h-screen bg-[var(--color-apple-pearl)]">
      <div className="mx-auto w-full max-w-[560px] px-7 py-14 sm:py-20">
        <header>
          <p className="text-[12px] wght-560 text-[var(--color-apple-muted)]">시작하기 전에</p>
          <h1
            className="mt-3 text-[30px] leading-[1.15] wght-620 text-[var(--color-apple-ink)] sm:text-[36px]"
            style={{ letterSpacing: "-0.012em" }}
          >
            약관과 개인정보 처리에
            <br />
            동의해 주세요
          </h1>
          <p className="mt-4 text-[14px] leading-[1.6] wght-450 text-[var(--color-apple-muted)]">
            올린 자료는 AI 분석을 위해 국외 AI 회사로 전송돼요. 자세한 내용은 각 문서에서 볼 수
            있어요.
          </p>
          {email ? (
            <p className="mt-3 text-[13px] wght-560 text-[var(--color-apple-ink)]">
              동의하는 계정: {email}
            </p>
          ) : null}
        </header>
        <ConsentForm userId={ownerId} />
        <ConsentExit userEmail={email} userId={ownerId} />
      </div>
    </main>
  );
}
