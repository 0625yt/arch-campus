import { redirect } from "next/navigation";
import { AppleHeroTopBar } from "@/components/apple-hero";
import { AppleShell } from "@/components/apple-shell";
import { tryGetOwnerId } from "@/lib/auth";
import { listToolMaterials } from "@/lib/data/tool-inputs";
import { AssignmentChat } from "./workspace";

export default async function AssignmentChatPage() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");
  const materials = await listToolMaterials(ownerId);
  return (
    <AppleShell width="wide" pb="tall">
      <AppleHeroTopBar back={{ href: "/dashboard/tools", label: "도구" }} />
      <AssignmentChat materials={materials} ownerId={ownerId} />
    </AppleShell>
  );
}
