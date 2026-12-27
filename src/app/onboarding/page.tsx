import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { getOwnerId } from "@/lib/auth";
import { safeAuthRedirect, withNext } from "@/lib/auth-redirect";
import { ensureConsent } from "@/lib/data/consent";
import { getProfile } from "@/lib/data/profile";
import { inferSemester } from "@/lib/semester";
import { saveOnboarding } from "./actions";
import { OnboardingForm } from "./onboarding-form";

export const dynamic = "force-dynamic";

export default async function OnboardingPage({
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

  if (process.env.NODE_ENV === "production" && (await ensureConsent(ownerId)) === "required") {
    redirect(withNext("/consent", withNext("/onboarding", next)));
  }

  const profile = await getProfile(ownerId);
  if (profile?.onboarded) redirect(next);

  const defaultSemester = inferSemester(new Date());

  return (
    <AuthShell
      title={
        <>
          안녕하세요,
          <br />
          어디서 공부하나요?
        </>
      }
      lead="학교를 알려 주면 캘린더에 우리 학교 학사 일정도 같이 보여 드려요."
    >
      <OnboardingForm
        action={saveOnboarding}
        next={next}
        defaultEmail={profile?.email ?? ""}
        defaultDisplayName={profile?.displayName ?? ""}
        defaultSemesterYear={defaultSemester.year}
        defaultSemesterTerm={defaultSemester.term}
      />
    </AuthShell>
  );
}
