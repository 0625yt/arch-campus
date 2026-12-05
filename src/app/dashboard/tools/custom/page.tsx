import { redirect } from "next/navigation";
import { AppleHeroTopBar } from "@/components/apple-hero";
import { AppleShell } from "@/components/apple-shell";
import { tryGetOwnerId } from "@/lib/auth";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { CustomTools } from "./custom-tools";

export default async function CustomToolsPage() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");
  const { data } = await getAdminSupabase()
    .from("materials")
    .select("id, title")
    .eq("owner_id", ownerId)
    .not("full_text", "is", null)
    .order("uploaded_at", { ascending: false })
    .limit(80);

  return (
    <AppleShell width="wide" pb="tall">
      <AppleHeroTopBar back={{ href: "/dashboard/tools", label: "도구" }} />
      <CustomTools ownerId={ownerId} materials={data ?? []} />
    </AppleShell>
  );
}
