import { redirect } from "next/navigation";
import { getOwnerId } from "@/lib/auth";
import { ensureConsent } from "@/lib/data/consent";
import { getProfile } from "@/lib/data/profile";
import { inferSemester } from "@/lib/semester";
import { saveOnboarding } from "./actions";
import { OnboardingForm } from "./onboarding-form";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  let ownerId: string;
  try {
    ownerId = await getOwnerId();
  } catch {
    redirect("/login");
  }

  if (process.env.NODE_ENV === "production" && (await ensureConsent(ownerId)) === "required") {
    redirect("/consent");
  }

  const profile = await getProfile(ownerId);
  if (profile?.onboarded) redirect("/dashboard");

  const defaultSemester = inferSemester(new Date());

  return (
    <main className="auth-light min-h-screen bg-[var(--color-apple-pearl)]">
      <div className="relative mx-auto w-full max-w-[560px] px-7 py-14 sm:py-20">
        {/* 옅은 색 글로우 */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[40%]"
          style={{
            background:
              "radial-gradient(ellipse 70% 50% at 50% 0%, rgba(122, 166, 214, 0.10), transparent 70%)",
          }}
        />

        <header>
          <p className="text-[12px] wght-560 text-[var(--color-apple-muted)]">첫 설정</p>
          <h1
            className="mt-3 text-[30px] leading-[1.15] wght-620 text-[var(--color-apple-ink)] sm:text-[36px]"
            style={{ letterSpacing: "-0.012em" }}
          >
            안녕하세요,
            <br />
            어디서 공부하나요?
          </h1>
          <p className="mt-4 text-[14px] leading-[1.6] wght-450 text-[var(--color-apple-muted)]">
            학교를 알려주면 캘린더에 우리 학교 학사 일정을 함께 보여드려요.
          </p>
        </header>

        <OnboardingForm
          action={saveOnboarding}
          defaultEmail={profile?.email ?? ""}
          defaultDisplayName={profile?.displayName ?? ""}
          defaultSemesterYear={defaultSemester.year}
          defaultSemesterTerm={defaultSemester.term}
        />
      </div>
    </main>
  );
}
