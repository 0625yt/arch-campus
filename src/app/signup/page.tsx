import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { getCurrentUser } from "@/lib/supabase/server";
import { SignupPanel } from "./signup-panel";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "회원가입" };

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const user = await getCurrentUser();
  if (user) redirect("/dashboard");

  const { next, error } = await searchParams;

  return (
    <AuthShell
      tower="form"
      title={
        <>
          한 학기,
          <br />
          함께 시작해요
        </>
      }
      lead="구글이나 이메일로 가입하고 내 자료부터 바로 올려 보세요."
    >
      <SignupPanel next={next} error={error} />
    </AuthShell>
  );
}
