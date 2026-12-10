import { redirect } from "next/navigation";
import { AppleHero, AppleHeroTopBar } from "@/components/apple-hero";
import { AppleShell } from "@/components/apple-shell";
import { tryGetOwnerId } from "@/lib/auth";
import { ToolWorkbench } from "../tool-workbench";
import { ReportChecklistWizard } from "./wizard";

export const dynamic = "force-dynamic";

export default async function ReportChecklistPage() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");

  return (
    <AppleShell width="wide">
      <AppleHeroTopBar back={{ href: "/dashboard/tools", label: "도구" }} chip="과제 · 2단계" />
      <ToolWorkbench tool="report-checklist">
        <AppleHero
          title="교수 요구사항 체크"
          sub="과제 공지에서 분량, 형식, 인용, 마감, 제출 방식을 체크리스트로 뽑아요. 본문은 직접 써요"
        />
        <div className="mt-6 fade-up fade-up-3 sm:mt-8">
          <ReportChecklistWizard />
        </div>
      </ToolWorkbench>
    </AppleShell>
  );
}
