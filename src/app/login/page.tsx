import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { safeAuthRedirect } from "@/lib/auth-redirect";
import { getCurrentUser } from "@/lib/supabase/server";
import { LoginPanel } from "./login-panel";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "로그인" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;
  const user = await getCurrentUser();
  if (user) redirect(safeAuthRedirect(next));

  return (
    <AuthShell
      tower
      title={
        <>
          한 학기,
          <br />
          흩어지지 않게
        </>
      }
      lead="강의자료와 강의계획서를 올리면 오늘 할 일이 보여요."
    >
      <LoginPanel next={next} error={error} />
    </AuthShell>
  );
}
