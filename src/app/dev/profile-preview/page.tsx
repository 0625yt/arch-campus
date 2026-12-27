import { notFound } from "next/navigation";
import { PalEditor } from "@/app/dashboard/profile/edit/pal-editor";
import { ProfileView } from "@/app/dashboard/profile/profile-view";
import { AppleShell } from "@/components/apple-shell";
import { GlobalTopbar } from "@/components/global-topbar";
import { MobileTabBar, MobileTopbar } from "@/components/mobile-nav";
import { DEFAULT_PAL, type PalDay, palMood, palMoodLine, parsePal } from "@/lib/pal";

const arches = [
  { id: "preview-history", name: "건축사", color: null, stage: 4 as const },
  { id: "preview-structures", name: "구조역학", color: null, stage: 3 as const },
  { id: "preview-studio", name: "설계스튜디오", color: null, stage: 2 as const },
  { id: "preview-env", name: "환경공학", color: null, stage: 1 as const },
];
const stats = { recordings: 1, finishedArches: 1, reviewStreak: 4, pastDeadlines: 2 };
const nextArch = {
  name: "구조역학",
  color: null,
  stage: 3 as const,
  cta: "복습하기",
  href: "/dashboard/review",
};
const day: PalDay = { hour: 15, deadlineSoon: false, doneToday: true };

/**
 * `/dev/profile-preview` shows the profile with sample data; `?view=edit` the editor.
 * `shape`, `tone`, `face`, `hat`, `item` pick the pal, for design checks.
 */
export default async function ProfilePreviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  if (process.env.NODE_ENV === "production" && process.env.VERCEL_ENV !== "preview") notFound();
  const params = await searchParams;
  const pal = parsePal({ ...DEFAULT_PAL, item: "books", ...params });
  return (
    <div className="dashboard-canvas relative isolate min-h-dvh">
      <GlobalTopbar />
      <MobileTopbar />
      <AppleShell width="default">
        {params.view === "edit" ? (
          <PalEditor
            name="윤서"
            initial={pal}
            earned={["cap", "books"]}
            stats={stats}
            nextArch={nextArch}
            preview
          />
        ) : (
          <ProfileView
            name="윤서"
            meta="한빛대 건축학과 3학년"
            pal={pal}
            face={palMood(pal, day)}
            moodLine={palMoodLine(pal, day)}
            arches={arches}
            earned={["cap", "books"]}
            editHref="/dev/profile-preview?view=edit"
          />
        )}
      </AppleShell>
      <MobileTabBar />
    </div>
  );
}
