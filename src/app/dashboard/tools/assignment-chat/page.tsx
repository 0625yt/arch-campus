import { redirect } from "next/navigation";
import { AppleHeroTopBar } from "@/components/apple-hero";
import { AppleShell } from "@/components/apple-shell";
import { tryGetOwnerId } from "@/lib/auth";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { AssignmentChat } from "./workspace";

export default async function AssignmentChatPage() {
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
      <AssignmentChat materials={data ?? []} ownerId={ownerId} />
    </AppleShell>
  );
}
