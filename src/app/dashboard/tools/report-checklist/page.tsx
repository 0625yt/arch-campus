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
          eyebrow="교수 요구사항 체크"
          title="공지에 숨은"
          titleMuted="감점 포인트"
          sub="분량·형식·인용·마감·제출 방식까지 체크리스트로 정리. 본문은 본인이 직접."
        />
        <div className="mt-6 fade-up fade-up-3 sm:mt-8">
          <ReportChecklistWizard />
        </div>
      </ToolWorkbench>
    </AppleShell>
  );
}
