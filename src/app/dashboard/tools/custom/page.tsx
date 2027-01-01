import { redirect } from "next/navigation";
import { AppleHeroTopBar } from "@/components/apple-hero";
import { AppleShell } from "@/components/apple-shell";
import { tryGetOwnerId } from "@/lib/auth";
import { listToolMaterials } from "@/lib/data/tool-inputs";
import { CustomTools } from "./custom-tools";

export default async function CustomToolsPage() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");
  const materials = await listToolMaterials(ownerId);

  return (
    <AppleShell width="wide" pb="tall">
      <AppleHeroTopBar back={{ href: "/dashboard/tools", label: "도구" }} />
      <CustomTools ownerId={ownerId} materials={materials} />
    </AppleShell>
  );
}
