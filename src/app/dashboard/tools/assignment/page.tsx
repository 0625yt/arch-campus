import { redirect } from "next/navigation";
import { z } from "zod";
import { AppleHeroTopBar } from "@/components/apple-hero";
import { AppleShell } from "@/components/apple-shell";
import { ToolHead } from "@/components/tool-form";
import { tryGetOwnerId } from "@/lib/auth";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { ToolWorkbench } from "../tool-workbench";
import { AssignmentWorkspace } from "./workspace";

export default async function AssignmentPage({
  searchParams,
}: {
  searchParams: Promise<{ project?: string }>;
}) {
  const project = z.uuid().safeParse((await searchParams).project);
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
      <ToolWorkbench tool="assignment" materials={data ?? []} ownerId={ownerId}>
        <ToolHead
          tool="assignment"
          title="과제 도우미"
          sub="조건을 읽고, 자료와 내 생각을 이어 초안을 만들어요"
        />
        <AssignmentWorkspace
          key={project.data ?? "latest"}
          materials={data ?? []}
          ownerId={ownerId}
          initialProject={project.data}
        />
      </ToolWorkbench>
    </AppleShell>
  );
}
