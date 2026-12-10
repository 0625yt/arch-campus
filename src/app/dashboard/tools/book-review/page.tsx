import { redirect } from "next/navigation";
import { AppleHero, AppleHeroTopBar } from "@/components/apple-hero";
import { AppleShell } from "@/components/apple-shell";
import { tryGetOwnerId } from "@/lib/auth";
import { ToolWorkbench } from "../tool-workbench";
import { BookReviewWizard } from "./wizard";

export const dynamic = "force-dynamic";

export default async function BookReviewWizardPage() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");

  return (
    <AppleShell width="wide">
      <AppleHeroTopBar back={{ href: "/dashboard/tools", label: "도구" }} chip="독후감 · 3단계" />
      <ToolWorkbench tool="book-review" ownerId={ownerId}>
        <AppleHero
          title="독후감 초안"
          sub="책 정보와 내 메모로 4~8단락 초안을 만들어요. 인용 출처와 AI 초안 표시가 붙고, 내 표현으로 바로 다시 쓸 수 있어요"
        />
        <div className="mt-6 fade-up fade-up-3 sm:mt-8">
          <BookReviewWizard ownerId={ownerId} />
        </div>
      </ToolWorkbench>
    </AppleShell>
  );
}
