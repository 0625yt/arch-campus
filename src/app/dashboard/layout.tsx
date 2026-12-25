import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CommandPalette } from "@/components/command-palette";
import { DashboardScrollReset } from "@/components/dashboard-scroll-reset";
import { GlobalTopbar } from "@/components/global-topbar";
import { JobsDock } from "@/components/jobs-dock";
import { LectureUploadStrip } from "@/components/lecture-upload-status";
import { MenuSky } from "@/components/menu-sky";
import { MobileTabBar, MobileTopbar } from "@/components/mobile-nav";
import { NavigationProgress } from "@/components/navigation-progress";
import { RouteMotion } from "@/components/soft-motion";
import { tryGetOwnerId } from "@/lib/auth";
import { ensureConsent } from "@/lib/data/consent";
import { getProfile } from "@/lib/data/profile";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");

  if (process.env.NODE_ENV === "production" && (await ensureConsent(ownerId)) === "required") {
    redirect("/consent");
  }

  const profile = await getProfile(ownerId);
  // DEV에서는 fallback user가 profile 없이도 통과 — auth.ts §1 정책과 짝
  if (!profile?.onboarded && process.env.NODE_ENV === "production") {
    redirect("/onboarding");
  }

  return (
    <div className="flex h-screen-safe flex-col overflow-hidden">
      <Suspense fallback={null}>
        <NavigationProgress />
      </Suspense>
      <RouteMotion />
      <GlobalTopbar />
      <MobileTopbar />
      <LectureUploadStrip />
      <main
        data-dashboard-scroll
        className="dashboard-canvas flex-1 overflow-y-auto overscroll-contain pb-[calc(84px+env(safe-area-inset-bottom)+var(--material-bar-h,0px)+var(--jobs-dock-h,0px))] md:pb-0"
      >
        <MenuSky />
        <DashboardScrollReset />
        {children}
      </main>
      <MobileTabBar />
      <CommandPalette />
      <JobsDock />
    </div>
  );
}
