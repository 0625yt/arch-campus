import { notFound } from "next/navigation";
import { PalEditor } from "@/app/dashboard/profile/edit/pal-editor";
import { ProfileView } from "@/app/dashboard/profile/profile-view";
import { AppleShell } from "@/components/apple-shell";
import { GlobalTopbar } from "@/components/global-topbar";
import { MobileTabBar, MobileTopbar } from "@/components/mobile-nav";
import { DEFAULT_PAL, PAL_FORMS, type PalDay, type PalForm, parsePal } from "@/lib/pal";

const arches = [
  { id: "preview-history", name: "건축사", color: null, stage: 4 as const },
  { id: "preview-structures", name: "구조역학", color: null, stage: 3 as const },
  { id: "preview-studio", name: "설계스튜디오", color: null, stage: 2 as const },
  { id: "preview-env", name: "환경공학", color: null, stage: 1 as const },
];
const lines: Partial<Record<PalForm, string>> = {
  coffee: "건축사 중간고사, 3일 남았어요.",
  clock: "설계스튜디오 과제, 5시간 남았어요.",
  phones: "지금은 구조역학 수업 시간이에요.",
  flame: "7일째 이어서 복습하고 있어요.",
  toast: "다음 수업까지 2시간 비어 있어요.",
  cloud: "오늘은 일정이 없는 날이에요.",
  star: "오늘 일정과 복습을 다 마쳤어요.",
};

/**
 * `/dev/profile-preview` shows the profile with sample data; `?view=edit` the editor.
 * `form`, `tone` and `face` pick the pal, `day` the form the sample day turns it into.
 */
export default async function ProfilePreviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  if (process.env.NODE_ENV === "production" && process.env.VERCEL_ENV !== "preview") notFound();
  const params = await searchParams;
  const pal = parsePal({ ...DEFAULT_PAL, ...params });
  const form = (params.day && params.day in PAL_FORMS ? params.day : "coffee") as PalForm;
  const line = lines[form];
  const day: PalDay | null = line ? { form, line } : null;
  return (
    <div className="dashboard-canvas relative isolate min-h-dvh">
      <GlobalTopbar />
      <MobileTopbar />
      <AppleShell width="default">
        {params.view === "edit" ? (
          <PalEditor name="윤서" initial={pal} preview />
        ) : (
          <ProfileView
            name="윤서"
            meta="한빛대 건축학과 3학년"
            pal={pal}
            day={day}
            arches={arches}
            editHref="/dev/profile-preview?view=edit"
          />
        )}
      </AppleShell>
      <MobileTabBar />
    </div>
  );
}
