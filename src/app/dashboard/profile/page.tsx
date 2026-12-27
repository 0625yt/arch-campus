import { redirect } from "next/navigation";
import { AppleShell } from "@/components/apple-shell";
import { BackLink } from "@/components/page-header";
import { tryGetOwnerId } from "@/lib/auth";
import { palMood, palMoodLine } from "@/lib/pal";
import { loadProfile } from "./load";
import { ProfileView } from "./profile-view";

export const dynamic = "force-dynamic";
export const metadata = { title: "내 프로필" };

export default async function ProfilePage() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");
  const data = await loadProfile(ownerId);
  return (
    <AppleShell width="default">
      <BackLink href="/dashboard/settings" label="설정" />
      <ProfileView
        name={data.name}
        meta={data.meta}
        pal={data.pal}
        face={palMood(data.pal, data.day)}
        moodLine={palMoodLine(data.pal, data.day)}
        arches={data.arches}
        earned={data.earned}
      />
    </AppleShell>
  );
}
