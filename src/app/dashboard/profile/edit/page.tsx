import { redirect } from "next/navigation";
import { AppleShell } from "@/components/apple-shell";
import { tryGetOwnerId } from "@/lib/auth";
import { getPal } from "@/lib/data/pal";
import { getProfile } from "@/lib/data/profile";
import { DEFAULT_PAL } from "@/lib/pal";
import { profileName } from "../load";
import { PalEditor } from "./pal-editor";

export const dynamic = "force-dynamic";
export const metadata = { title: "꾸미기" };

export default async function PalEditPage() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");
  const [profile, pal] = await Promise.all([getProfile(ownerId), getPal(ownerId)]);
  return (
    <AppleShell width="default">
      <PalEditor name={profileName(profile)} initial={pal ?? DEFAULT_PAL} />
    </AppleShell>
  );
}
