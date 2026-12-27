import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { getOwnerId } from "@/lib/auth";
import { safeAuthRedirect, withNext } from "@/lib/auth-redirect";
import { ensureConsent } from "@/lib/data/consent";
import { getProfile } from "@/lib/data/profile";
import { getUniversity } from "@/lib/data/universities";
import { inferSemester } from "@/lib/semester";
import { saveOnboarding } from "./actions";
import { OnboardingForm } from "./onboarding-form";

export const dynamic = "force-dynamic";

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; edit?: string }>;
}) {
  const params = await searchParams;
  const next = safeAuthRedirect(params.next);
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
  // The profile page sends a student back here with `edit` to change what they saved.
  const editing = Boolean(profile?.onboarded && params.edit);
  if (profile?.onboarded && !editing) redirect(next);
  const school =
    editing && profile?.universityId
      ? // Keep the saved id when the lookup fails; saving checks it again.
        ((await getUniversity(profile.universityId).catch(() => null)) ?? {
          id: profile.universityId,
          name: profile.university ?? "",
          region: "",
          campus: "",
        })
      : null;

  // A saved semester stays as it is unless the student changes it themselves.
  const defaultSemester =
    editing && profile?.semesterYear && profile.semesterTerm
      ? { year: profile.semesterYear, term: profile.semesterTerm }
      : inferSemester(new Date());

  return (
    <AuthShell
      title={
        editing ? (
          "이름과 학교 고치기"
        ) : (
          <>
            안녕하세요,
            <br />
            어디서 공부하나요?
          </>
        )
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
        saved={
          editing && profile
            ? {
                school,
                university: profile.university ?? "",
                department: profile.department ?? "",
                year: profile.year,
              }
            : undefined
        }
      />
    </AuthShell>
  );
}
