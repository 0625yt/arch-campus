import { redirect } from "next/navigation";
import { AppleShell } from "@/components/apple-shell";
import { BackLink } from "@/components/page-header";
import { tryGetOwnerId } from "@/lib/auth";
import { loadProfile } from "./load";
import { PalWash } from "./pal-wash";
import { ProfileView } from "./profile-view";

export const dynamic = "force-dynamic";
export const metadata = { title: "내 프로필" };

export default async function ProfilePage() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");
  const data = await loadProfile(ownerId);
  return (
    <>
      <PalWash tone={data.pal.tone} />
      <AppleShell width="default">
        <BackLink href="/dashboard/settings" label="설정" />
        <ProfileView {...data} />
      </AppleShell>
    </>
  );
}
