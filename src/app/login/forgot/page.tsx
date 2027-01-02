import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { getCurrentUser } from "@/lib/supabase/server";
import { ForgotPanel } from "./forgot-panel";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "비밀번호 찾기" };

export default async function ForgotPage() {
  const user = await getCurrentUser();
  if (user) redirect("/dashboard");

  return (
    <AuthShell
      tower
      title="비밀번호를 잊으셨나요?"
      lead="가입한 이메일을 적으면 다시 만들 링크를 보내 드려요."
    >
      <ForgotPanel />
    </AuthShell>
  );
}
