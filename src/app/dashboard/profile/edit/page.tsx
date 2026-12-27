import { redirect } from "next/navigation";
import { AppleShell } from "@/components/apple-shell";
import { tryGetOwnerId } from "@/lib/auth";
import { loadProfile } from "../load";
import { PalEditor } from "./pal-editor";

export const dynamic = "force-dynamic";
export const metadata = { title: "꾸미기" };

export default async function PalEditPage() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");
  const data = await loadProfile(ownerId);
  return (
    <AppleShell width="default">
      <PalEditor
        name={data.name}
        initial={data.pal}
        earned={data.earned}
        stats={data.stats}
        nextArch={data.nextArch}
      />
    </AppleShell>
  );
}
