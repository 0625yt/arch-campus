import { notFound } from "next/navigation";
import { PalEditor } from "@/app/dashboard/profile/edit/pal-editor";
import { IconView } from "@/app/dashboard/profile/icon/icon-view";
import { PalWash } from "@/app/dashboard/profile/pal-wash";
import { ProfileView } from "@/app/dashboard/profile/profile-view";
import { AppleShell } from "@/components/apple-shell";
import { GlobalTopbar } from "@/components/global-topbar";
import { MobileTabBar, MobileTopbar } from "@/components/mobile-nav";
import { OpeningScreen } from "@/components/pal/opening";
import { DASHBOARD_SCROLL } from "@/lib/dashboard-scroll";
import { DEFAULT_PAL, PAL_FACES, type PalDay, type PalFace, parsePal } from "@/lib/pal";

const arches = [
  { id: "preview-history", name: "건축사", color: null, stage: 4 as const },
  { id: "preview-structures", name: "구조역학", color: null, stage: 3 as const },
  { id: "preview-studio", name: "설계스튜디오", color: null, stage: 2 as const },
  { id: "preview-env", name: "환경공학", color: null, stage: 1 as const },
];
const lines: Partial<Record<PalFace, string>> = {
  cross: "건축사 중간고사, 3일 남았어요.",
  wow: "설계스튜디오 과제, 5시간 남았어요.",
  open: "지금은 구조역학 수업 시간이에요.",
  love: "7일째 이어서 복습하고 있어요.",
  wink: "다음 수업까지 2시간 비어 있어요.",
  sleepy: "오늘은 일정이 없는 날이에요.",
  smile: "오늘 일정과 복습을 다 마쳤어요.",
};

/**
 * `/dev/profile-preview` shows the profile with sample data; `?view=edit` the editor,
 * `?view=opening` what opening the app looks like, `?view=icon` the app icon page.
 * `tone` and `face` pick the pal, `day` the face the sample day puts on it, `auto=false` stops that.
 */
export default async function ProfilePreviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  if (process.env.NODE_ENV === "production" && process.env.VERCEL_ENV !== "preview") notFound();
  const params = await searchParams;
  const pal = parsePal({ ...DEFAULT_PAL, ...params, auto: params.auto !== "false" });
  const face = (params.day && params.day in PAL_FACES ? params.day : "cross") as PalFace;
  const line = lines[face];
  const day: PalDay | null = line ? { face, line } : null;
  return (
    <div className="flex h-screen-safe flex-col overflow-hidden">
      {params.view === "opening" && (
        <>
          <script>{"document.documentElement.dataset.opening=performance.now()"}</script>
          <OpeningScreen tone={pal.tone} face={pal.face} />
        </>
      )}
      <GlobalTopbar pal={pal} />
      <MobileTopbar pal={pal} />
      <main data-dashboard-scroll className={DASHBOARD_SCROLL}>
        {params.view === "edit" ? (
          <PalEditor name="윤서" initial={pal} preview />
        ) : params.view === "icon" ? (
          <IconView pal={pal} device="ios" />
        ) : (
          <>
            <PalWash tone={pal.tone} />
            <AppleShell width="default">
              <ProfileView
                name="윤서"
                meta="한빛대 건축학과 3학년"
                pal={pal}
                day={day}
                arches={arches}
                editHref="/dev/profile-preview?view=edit"
              />
            </AppleShell>
          </>
        )}
      </main>
      <MobileTabBar />
    </div>
  );
}
