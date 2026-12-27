import { redirect } from "next/navigation";
import { AppleHeroTopBar } from "@/components/apple-hero";
import { AppleShell } from "@/components/apple-shell";
import { ToolHead } from "@/components/tool-form";
import { tryGetOwnerId } from "@/lib/auth";
import { SubmissionReviewForm } from "./review-form";

export default async function SubmissionReviewPage() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");

  return (
    <AppleShell width="wide">
      <AppleHeroTopBar back={{ href: "/dashboard/tools", label: "도구" }} />
      <ToolHead
        tool="submission-review"
        title="제출 전 내 초안 점검"
        sub="교수님 기준과 내 문서를 대조해 빠진 조건을 찾아요"
      />
      <SubmissionReviewForm ownerId={ownerId} />
    </AppleShell>
  );
}
