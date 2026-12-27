import { redirect } from "next/navigation";
import { AppleHeroTopBar } from "@/components/apple-hero";
import { AppleShell } from "@/components/apple-shell";
import { ToolHead } from "@/components/tool-form";
import { tryGetOwnerId } from "@/lib/auth";
import { ToolWorkbench } from "../tool-workbench";
import { ReportChecklistWizard } from "./wizard";

export const dynamic = "force-dynamic";

export default async function ReportChecklistPage() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");

  return (
    <AppleShell width="wide">
      <AppleHeroTopBar back={{ href: "/dashboard/tools", label: "도구" }} />
      <ToolWorkbench tool="report-checklist">
        <ToolHead
          tool="report-checklist"
          title="교수 요구사항 확인"
          sub="공지에서 분량, 형식, 마감을 뽑아요. 본문은 직접 써요"
        />
        <div className="fade-up">
          <ReportChecklistWizard ownerId={ownerId} />
        </div>
      </ToolWorkbench>
    </AppleShell>
  );
}
