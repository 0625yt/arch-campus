import { redirect } from "next/navigation";
import { AppleHeroTopBar } from "@/components/apple-hero";
import { AppleShell } from "@/components/apple-shell";
import { ToolHead } from "@/components/tool-form";
import { tryGetOwnerId } from "@/lib/auth";
import { ToolWorkbench } from "../tool-workbench";
import { BookReviewWizard } from "./wizard";

export const dynamic = "force-dynamic";

export default async function BookReviewWizardPage() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");

  return (
    <AppleShell width="wide">
      <AppleHeroTopBar back={{ href: "/dashboard/tools", label: "도구" }} />
      <ToolWorkbench tool="book-review" ownerId={ownerId}>
        <ToolHead
          tool="book-review"
          title="독후감 초안"
          sub="책 정보와 내 메모로 초안을 만들고, 내 표현으로 다시 써요"
        />
        <div className="fade-up">
          <BookReviewWizard ownerId={ownerId} />
        </div>
      </ToolWorkbench>
    </AppleShell>
  );
}
