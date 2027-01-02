import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AskHost } from "@/components/ask";
import { CommandPalette } from "@/components/command-palette";
import { DashboardScrollReset } from "@/components/dashboard-scroll-reset";
import { GlobalTopbar } from "@/components/global-topbar";
import { JobsDock } from "@/components/jobs-dock";
import { LectureUploadStrip } from "@/components/lecture-upload-status";
import { MobileTabBar, MobileTopbar } from "@/components/mobile-nav";
import { NativeWidgetSync } from "@/components/native-widget-sync";
import { NavigationProgress } from "@/components/navigation-progress";
import { DeviceGuard } from "@/components/offline/device-guard";
import { OpeningScreen } from "@/components/pal/opening";
import { RouteMotion } from "@/components/soft-motion";
import { tryGetOwnerId } from "@/lib/auth";
import { DASHBOARD_SCROLL } from "@/lib/dashboard-scroll";
import { ensureConsent } from "@/lib/data/consent";
import { getPal } from "@/lib/data/pal";
import { getProfile } from "@/lib/data/profile";
import { DEFAULT_PAL, launchImages, palIcon, palKey } from "@/lib/pal";

/** Adding the app to a home screen from any of these pages keeps the student's own pal on it. */
export async function generateMetadata(): Promise<Metadata> {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) return {};
  const key = palKey((await getPal(ownerId)) ?? DEFAULT_PAL);
  return {
    manifest: `/api/manifest/${key}`,
    appleWebApp: { title: "arch", startupImage: launchImages(key) },
    // iOS looks for this name before it uses the startup images; Next only writes the new one.
    other: { "apple-mobile-web-app-capable": "yes" },
    icons: {
      icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
      apple: [{ url: palIcon(key, 180), sizes: "180x180", type: "image/png" }],
    },
  };
}

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");

  const [consent, profile, stored] = await Promise.all([
    process.env.NODE_ENV === "production" ? ensureConsent(ownerId) : "ok",
    getProfile(ownerId),
    getPal(ownerId),
  ]);
  if (consent === "required") redirect("/consent");
  const pal = stored ?? DEFAULT_PAL;
  // DEV에서는 fallback user가 profile 없이도 통과 — auth.ts §1 정책과 짝
  if (!profile?.onboarded && process.env.NODE_ENV === "production") {
    redirect("/onboarding");
  }

  return (
    <div className="flex h-screen-safe flex-col overflow-hidden">
      <OpeningScreen tone={pal.tone} face={pal.face} />
      <DeviceGuard ownerId={ownerId} />
      <Suspense fallback={null}>
        <NavigationProgress />
      </Suspense>
      <RouteMotion />
      <GlobalTopbar pal={pal} />
      <MobileTopbar pal={pal} />
      <LectureUploadStrip />
      <main data-dashboard-scroll className={DASHBOARD_SCROLL}>
        <DashboardScrollReset />
        {children}
      </main>
      <MobileTabBar />
      <CommandPalette />
      <AskHost />
      <JobsDock />
      <NativeWidgetSync />
    </div>
  );
}
