import { redirect } from "next/navigation";
import { z } from "zod";
import { AppleHeroTopBar } from "@/components/apple-hero";
import { AppleShell } from "@/components/apple-shell";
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
        <header className="mb-6 border-b border-[var(--color-apple-hairline)] pb-5">
          <h1 className="text-4xl wght-700 tracking-tight sm:text-5xl">과제 도우미</h1>
          <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-[var(--color-apple-muted)]">
            과제 안내에서 제출 조건을 읽고, 참고 PDF와 내 생각을 연결해 리포트나 발표 초안을
            만들어요.
          </p>
        </header>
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
