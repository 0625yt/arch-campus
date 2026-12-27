import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { getOwnerId } from "@/lib/auth";
import { safeAuthRedirect } from "@/lib/auth-redirect";
import { hasCurrentConsent } from "@/lib/data/consent";
import { getCurrentUser } from "@/lib/supabase/server";
import { ConsentExit } from "./consent-exit";
import { ConsentForm } from "./consent-form";

export const dynamic = "force-dynamic";

export default async function ConsentPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const next = safeAuthRedirect((await searchParams).next);
  let ownerId: string;
  try {
    ownerId = await getOwnerId();
  } catch {
    redirect("/login");
  }
  if ((await hasCurrentConsent(ownerId)) === true) redirect(next);
  const user = await getCurrentUser().catch(() => null);
  const email = user?.id === ownerId ? (user.email ?? null) : null;

  return (
    <AuthShell
      title="약관과 개인정보 처리에 동의해 주세요"
      lead={
        <>
          <span>
            올린 자료는 AI 분석을 위해 국외 AI 회사로 전송돼요. 자세한 내용은 각 문서에서 볼 수
            있어요.
          </span>
          {email ? (
            <span>
              동의하는 계정: <b>{email}</b>
            </span>
          ) : null}
        </>
      }
    >
      <ConsentForm userId={ownerId} next={next} />
      <ConsentExit userEmail={email} userId={ownerId} />
    </AuthShell>
  );
}
